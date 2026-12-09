import { useUi } from "@/stores/ui";
import { CheckoutModal } from "@/screens/store/Checkout";
import { AbilitiesModal } from "@/screens/store/AbilitiesModal";
import { AddAgentToRoomModal } from "./AddAgentToRoomModal";
import { DeleteFolderModal } from "./DeleteFolderModal";
import { RenameRoomModal } from "./RenameRoomModal";
import { RenameTabModal } from "@/components/sidebar/tab-names";
import { FolderModal } from "./FolderModal";
import { InviteLinkModal } from "./InviteLinkModal";
import { PersonalizeModal } from "./PersonalizeModal";
import { MemberProfileModal } from "@/components/member/MemberProfileModal";
import { ProfileModal } from "@/components/profiles/ProfileModal";
import { InviteToRoomModal } from "./InviteToRoomModal";
import { NewConversationModal } from "./NewConversationModal";
import { RecoveryKeyModal } from "./RecoveryKeyModal";
import { ShareUrlModal } from "./ShareUrlModal";
import { SignOutModal } from "./SignOutModal";
import { VerifyDeviceModal } from "./VerifyDeviceModal";

const close = () => useUi.getState().set({ modal: null });

export function ModalHost() {
  const modal = useUi((s) => s.modal);
  if (!modal) return null;
  switch (modal.type) {
    case "new-conversation":
      return <NewConversationModal initialAgent={modal.agentMxid} initialUser={modal.userId} onClose={close} />;
    case "invite":
      return <InviteToRoomModal roomId={modal.roomId} tab={modal.tab ?? "people"} onClose={close} />;
    case "add-agent-to-room":
      return <AddAgentToRoomModal agentMxid={modal.agentMxid} onClose={close} />;
    case "checkout":
      return <CheckoutModal agentId={modal.agentId} next={modal.next} prompt={modal.prompt} onClose={close} />;
    case "abilities":
      return <AbilitiesModal agentId={modal.agentId} focus={modal.focus} onClose={close} />;
    case "profile":
      return <ProfileModal id={modal.id} onClose={close} />;
    case "personalize":
      return <PersonalizeModal userId={modal.userId} onClose={close} />;
    case "member":
      return <MemberProfileModal userId={modal.userId} roomId={modal.roomId} onClose={close} />;
    case "folder":
      return <FolderModal roomId={modal.roomId} id={modal.id} onClose={close} />;
    case "rename-room":
      return <RenameRoomModal roomId={modal.roomId} onClose={close} />;
    case "rename-tab":
      // Keyed: renaming another tab is a new dialog (never the last one's name, or its save in flight).
      return <RenameTabModal key={modal.siteId ?? modal.key} tabKey={modal.key} siteId={modal.siteId} current={modal.current} own={modal.own} onClose={close} />;
    case "delete-folder":
      return <DeleteFolderModal id={modal.id} onClose={close} />;
    case "share-url":
      return <ShareUrlModal url={modal.url} title={modal.title} onClose={close} />;
    case "invite-link":
      return <InviteLinkModal token={modal.token} onClose={close} />;
    case "sign-out":
      return <SignOutModal onClose={close} />;
    case "recovery-key":
      return <RecoveryKeyModal onClose={close} />;
    case "verify-device":
      return <VerifyDeviceModal deviceId={modal.deviceId} onClose={close} />;
  }
}
