import asyncio
import logging
from contextlib import aclosing, suppress
from dataclasses import dataclass

import psycopg
from django.conf import settings
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict

from . import live
from .models import LivePresentation

logger = logging.getLogger(__name__)


@dataclass
class Subscription:
    task: asyncio.Task
    clients: int = 1


_subscriptions = {}


def _connection_options():
    database = settings.DATABASES["default"]
    override = settings.LIVE_NOTIFY_DATABASE_URL
    if override:
        options = conninfo_to_dict(override)
    else:
        options = {
            key: database[setting]
            for key, setting in (
                ("dbname", "NAME"), ("user", "USER"), ("password", "PASSWORD"),
                ("host", "HOST"), ("port", "PORT"),
            )
            if database.get(setting)
        }
        django_options = database.get("OPTIONS", {})
        for key in ("sslmode", "sslrootcert", "sslcert", "sslkey", "options"):
            if key in django_options:
                options[key] = django_options[key]
        host = options.get("host", "")
        if host.endswith(".pooler.supabase.com"):
            # LISTEN is session-scoped. Request queries keep using the transaction pooler.
            options["port"] = 5432
    options.setdefault("sslmode", "require")
    options.setdefault("connect_timeout", 5)
    return options


async def _forward_updates(channel_layer):
    retry = 1
    listen = sql.SQL("LISTEN {}").format(sql.Identifier(live.POSTGRES_CHANNEL))
    latest = sql.SQL(
        "SELECT state FROM {} WHERE id = %s AND (state->>'revision')::bigint > %s"
    ).format(sql.Identifier(LivePresentation._meta.db_table))
    while True:
        try:
            async with await psycopg.AsyncConnection.connect(
                **_connection_options(), autocommit=True,
            ) as connection:
                await connection.execute(listen)
                revision = -1
                retry = 1
                while True:
                    # Read on the listener's existing session, including commits made before LISTEN.
                    cursor = await connection.execute(latest, (live.PRESENTATION_ID, revision))
                    row = await cursor.fetchone()
                    if row is not None:
                        state = row[0]
                        revision = state["revision"]
                        await channel_layer.group_send(live.GROUP, {"type": "live.state", "state": state})
                    # The generator locks this connection until we close it. Reading the
                    # latest revision covers any other commits in the same notification batch.
                    async with aclosing(connection.notifies(timeout=30, stop_after=1)) as notifications:
                        await anext(notifications, None)
        except (psycopg.Error, OSError, ValueError):
            if retry == 1:
                logger.warning("PostgreSQL live notifications are unavailable. Retrying; clients can still resync.")
        await asyncio.sleep(retry)
        retry = min(retry * 2, 15)


def subscribe(channel_layer):
    if not settings.LIVE_STATE_SHARED or not settings.DATABASES["default"]["ENGINE"].endswith("postgresql"):
        return False
    loop = asyncio.get_running_loop()
    subscription = _subscriptions.get(loop)
    if subscription:
        subscription.clients += 1
    else:
        _subscriptions[loop] = Subscription(loop.create_task(_forward_updates(channel_layer)))
    return True


async def unsubscribe():
    loop = asyncio.get_running_loop()
    subscription = _subscriptions[loop]
    subscription.clients -= 1
    if not subscription.clients:
        del _subscriptions[loop]
        subscription.task.cancel()
        with suppress(asyncio.CancelledError):
            await subscription.task
