from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.conf import settings

from . import live, live_notifications

read_state = database_sync_to_async(live.snapshot, thread_sensitive=False)
apply_command = database_sync_to_async(live.apply, thread_sensitive=False)


class LiveConsumer(AsyncJsonWebsocketConsumer):
    """Every connected screen joins one group and gets the full state on each change."""

    async def __call__(self, scope, receive, send):
        self.subscribed = False
        try:
            await super().__call__(scope, receive, send)
        finally:
            if self.subscribed:
                await live_notifications.unsubscribe()

    async def connect(self):
        await self.channel_layer.group_add(live.GROUP, self.channel_name)
        await self.accept()
        await self.send_json({
            "type": "state", "state": await read_state(), "shared": settings.LIVE_STATE_SHARED, "stream": live.stream_id(),
        })
        self.subscribed = live_notifications.subscribe(self.channel_layer)

    async def disconnect(self, code):
        await self.channel_layer.group_discard(live.GROUP, self.channel_name)

    async def receive_json(self, content, **kwargs):
        if not isinstance(content, dict):
            return
        if content.get("action") == "sync":
            revision = content.get("revision")
            state = await read_state(after_revision=revision if type(revision) is int and revision >= 0 else None)
            response = {"type": "sync"}
            if state is not None:
                response["state"] = state
            await self.send_json(response)
            return
        request_id = content.get("requestId")
        state = await apply_command(content)
        if state is not None:
            payload = {"type": "state", "state": state}
            if request_id is not None:
                payload["requestId"] = request_id
            try:
                await self.send_json(payload)
            finally:
                await self.channel_layer.group_send(live.GROUP, {
                    "type": "live.state", "state": state, "exclude": self.channel_name,
                })
        elif request_id is not None:
            rejected = content.get("action") in ("cue", "goto") or (
                content.get("action") == "next" and live._target_id(content) is not None
            )
            await self.send_json({"type": "ack", "requestId": request_id, "rejected": rejected})

    async def live_state(self, event):
        if event.get("exclude") != self.channel_name:
            await self.send_json({"type": "state", "state": event["state"]})
