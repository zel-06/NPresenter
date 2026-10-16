from asgiref.sync import async_to_sync
from channels.generic.websocket import JsonWebsocketConsumer

from . import live


class LiveConsumer(JsonWebsocketConsumer):
    """Every connected screen joins one group and gets the full state on each change."""

    def connect(self):
        async_to_sync(self.channel_layer.group_add)(live.GROUP, self.channel_name)
        self.accept()
        self.send_json({"type": "state", "state": live.snapshot()})

    def disconnect(self, code):
        async_to_sync(self.channel_layer.group_discard)(live.GROUP, self.channel_name)

    def receive_json(self, content, **kwargs):
        live.apply_and_broadcast(content)

    def live_state(self, event):
        self.send_json({"type": "state", "state": event["state"]})
