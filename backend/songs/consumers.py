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
        if not isinstance(content, dict):
            return
        request_id = content.get("requestId")
        state = live.apply(content)
        if state is not None:
            live.broadcast(state, reply=(self.channel_name, request_id))
        elif request_id is not None:
            rejected = content.get("action") in ("cue", "goto") or (
                content.get("action") == "next" and live._target_id(content) is not None
            )
            self.send_json({"type": "ack", "requestId": request_id, "rejected": rejected})

    def live_state(self, event):
        payload = {"type": "state", "state": event["state"]}
        reply = event.get("reply")
        if reply and reply[0] == self.channel_name:
            payload["requestId"] = reply[1]
        self.send_json(payload)
