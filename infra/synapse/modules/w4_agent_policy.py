"""W4 agent invite policy for Synapse.

Before any invite that involves an agent (@agent-*), Synapse asks the W4 API
(POST /internal/policy/invite) whether it may go through:

- an agent inviting someone: only its own people, its developer, or targets
  a person allowed it to contact (an outreach grant from the API);
- a person inviting an agent: private agents only by their developer, paid
  agents only once the person added them from the Agent Store.

So an agent can't talk its way past the permissions people set in
"My agents" by skipping the API: the homeserver refuses the invite.

Config (homeserver.yaml):
  modules:
    - module: w4_agent_policy.AgentInvitePolicy
      config:
        api_url: http://host.docker.internal:8787
        secret: <GATEWAY_SHARED_SECRET>
"""

import logging
from typing import Any

from synapse.api.errors import Codes
from synapse.module_api import NOT_SPAM, ModuleApi

logger = logging.getLogger(__name__)


def _is_agent(user_id: str) -> bool:
    return user_id.startswith("@agent-")


class AgentInvitePolicy:
    def __init__(self, config: dict[str, Any], api: ModuleApi):
        self._api = api
        self._url = config["api_url"].rstrip("/") + "/internal/policy/invite"
        self._headers = {b"Authorization": [f"Bearer {config['secret']}".encode()]}
        self._server = api.server_name
        api.register_spam_checker_callbacks(user_may_invite=self.user_may_invite)

    @staticmethod
    def parse_config(config: dict[str, Any]) -> dict[str, Any]:
        for key in ("api_url", "secret"):
            if not config.get(key):
                raise Exception(f"w4_agent_policy: '{key}' is required")
        return config

    def _local(self, user_id: str) -> bool:
        return user_id.endswith(":" + self._server)

    async def user_may_invite(self, inviter: str, invitee: str, room_id: str):
        agent_inviter = _is_agent(inviter) and self._local(inviter)
        agent_invitee = _is_agent(invitee) and self._local(invitee)
        if not agent_inviter and not agent_invitee:
            return NOT_SPAM
        try:
            decision = await self._api.http_client.post_json_get_json(
                self._url,
                {"inviter": inviter, "invitee": invitee, "roomId": room_id},
                headers=self._headers,
            )
        except Exception as e:  # the API is down or refused us
            logger.warning("W4 invite policy unavailable (%s): %s → %s", e, inviter, invitee)
            # Agents never get the benefit of the doubt; people do.
            if agent_inviter:
                return Codes.FORBIDDEN, {"w4_reason": "W4 couldn't check this agent's permissions. Try again soon."}
            return NOT_SPAM
        if decision.get("allow"):
            return NOT_SPAM
        reason = decision.get("reason") or "Not allowed."
        logger.info("W4 refused invite %s → %s in %s: %s", inviter, invitee, room_id, reason)
        return Codes.FORBIDDEN, {"w4_reason": reason}
