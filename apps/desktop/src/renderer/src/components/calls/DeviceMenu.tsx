import { ChevronUp, Mic, Video, Volume2 } from "lucide-react";
import { useState } from "react";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { activeDevice, switchDevice } from "@/core/calls/controller";
import { chosenDevice, deviceLabel, listDevices, type DeviceKind } from "@/core/calls/devices";
import { useUi } from "@/stores/ui";

const ICONS: Record<DeviceKind, typeof Mic> = { audioinput: Mic, videoinput: Video, audiooutput: Volume2 };

/** The small arrow beside the mic / camera button: pick which device the call uses. */
export function DeviceMenu({ kinds, label }: { kinds: DeviceKind[]; label: string }) {
  const [menu, setMenu] = useState<{ anchor: DOMRect; items: MenuItem[] } | null>(null);
  const open = async (anchor: DOMRect) => {
    const items: MenuItem[] = [];
    for (const kind of kinds) {
      const devices = await listDevices(kind);
      const current = activeDevice(kind) ?? chosenDevice(kind, devices);
      const Icon = ICONS[kind];
      devices.forEach((d, i) =>
        items.push({
          label: deviceLabel(d),
          icon: <Icon size={15} />,
          checked: d.deviceId === current,
          divider: i === 0 && items.length > 0,
          onSelect: () =>
            void switchDevice(kind, d.deviceId).catch(() => useUi.getState().toast(`Couldn't switch to ${deviceLabel(d)}.`, "error")),
        }),
      );
    }
    if (!items.length) items.push({ label: "No devices found", onSelect: () => undefined });
    setMenu({ anchor, items });
  };
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={(e) => void open(e.currentTarget.getBoundingClientRect())}
        className="-ml-2 flex h-6 w-6 items-center justify-center self-end rounded-full bg-[#3a3542] text-white/85 hover:bg-[#4a4453]"
      >
        <ChevronUp size={13} />
      </button>
      {menu && <Menu anchor={menu.anchor} items={menu.items} onClose={() => setMenu(null)} width={300} />}
    </>
  );
}
