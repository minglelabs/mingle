// Line icons, drawn here so the page loads no icon font.

import type { ReactNode } from 'react';

function Icon({ children, size = 22, fill = false }: { children: ReactNode; size?: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fill ? 0 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const LeaveIcon = () => (
  <Icon>
    <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
    <path d="M10 16l-4-4 4-4" />
    <path d="M6 12h9" />
  </Icon>
);

export const MapIcon = () => (
  <Icon>
    <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4z" />
    <path d="M9 4v14M15 6v14" />
  </Icon>
);

export const ChevronDown = () => (
  <Icon size={16}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

export const SoundOnIcon = () => (
  <Icon>
    <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Icon>
);

export const SoundOffIcon = () => (
  <Icon>
    <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z" />
    <path d="m16 9.5 5 5M21 9.5l-5 5" />
  </Icon>
);

export const SettingsIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.7 7.7 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.5 2.5h4l.5-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4-2-1.5z" />
  </Icon>
);

export const MicIcon = ({ size = 22 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </Icon>
);

export const MicOffIcon = ({ size = 22 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M9 9V6a3 3 0 0 1 5.7-1.3M15 11a3 3 0 0 1-4.6 2.5" />
    <path d="M5.5 11a6.5 6.5 0 0 0 10.4 5.2M18.5 11a6.5 6.5 0 0 1-.4 2.2M12 17.5V21M4 4l16 16" />
  </Icon>
);

export const SendIcon = () => (
  <Icon size={20}>
    <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon size={20}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);

export const TranslateIcon = ({ size = 14 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 5h8M8 3v2M5.5 5c.6 3 2.4 5.200 5 6.500M10.500 5c-.6 3-2.600 5.400-6 6.800" />
    <path d="m13 20 3.500-8 3.500 8M14.200 17.500h4.600" />
  </Icon>
);

export const DiceIcon = () => (
  <Icon size={16}>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01" />
  </Icon>
);

/** A paper slip hanging from a rope: the guestbook. */
export const NoteIcon = ({ size = 16 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M3 4.500h18M12 4.500V8" />
    <rect x="7" y="8" width="10" height="12.500" rx="1.500" />
    <path d="M10 12.500h4M10 16h4" />
  </Icon>
);

/** A magnifying glass: look for something. */
export const SearchIcon = () => (
  <Icon size={20}>
    <circle cx="11" cy="11" r="6.500" />
    <path d="m16 16 4.500 4.500" />
  </Icon>
);

/** A carousel: the canopy, its poles and a horse on the middle one. */
export const CarouselIcon = () => (
  <Icon size={20}>
    <path d="M3 8 12 3l9 5Z" />
    <path d="M4.500 8v12M19.500 8v12M12 8v4.500M7.800 13.600 6.600 15" />
    <path
      fill="currentColor"
      stroke="none"
      d="M7.800 13.400c.6-.6 1.500-.9 2.700-.9h2.900l1.500-2c.3-.3.700-.4 1-.2l1.500 1c.3.2.4.600.1.900l-.7.9c-.2.300-.6.400-.9.300l-.6-.2-.5 1.100v1.300l.6 2.900h-1.500l-.8-2.400h-3.500l-.9 2.400H8.200l.4-2.600c-.7-.4-1.100-1-.8-2.500Z"
    />
  </Icon>
);

/** Somebody on a chair. */
/** A video list: a screen with a play mark. */
export const PlayListIcon = () => (
  <Icon size={20}>
    <rect x="2.500" y="4.500" width="19" height="13" rx="2.500" />
    <path d="M10 8.300v5.400l4.600-2.700z" />
    <path d="M7 20.500h10" />
  </Icon>
);

export const SitIcon = () => (
  <Icon size={20}>
    <circle cx="10" cy="4.5" r="2.2" />
    <path d="M10 7.500v6h6v6.500" />
    <path d="M5 9v11M5 16h9M13.500 16v4" />
  </Icon>
);

/** Somebody on their feet. */
export const StandIcon = () => (
  <Icon size={20}>
    <circle cx="12" cy="4" r="2.2" />
    <path d="M12 6.500v8M12 14.500l-3 6M12 14.500l3 6M8 10h8" />
  </Icon>
);

export const PeopleIcon = () => (
  <Icon size={15}>
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19a5.500 5.500 0 0 1 11 0M16 5.800a3 3 0 0 1 0 5.400M17.500 14a5 5 0 0 1 3 5" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon size={16}>
    <path d="m5 12.500 4.500 4.500L19 7.500" />
  </Icon>
);

export const SmileIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.500" />
    <path d="M8.500 14a4.500 4.500 0 0 0 7 0M9 9.500h.01M15 9.500h.01" />
  </Icon>
);

export const AppleIcon = () => (
  <Icon size={20} fill>
    <path d="M16.4 12.700c0-2.300 1.900-3.400 2-3.500-1.100-1.600-2.800-1.800-3.400-1.800-1.400-.1-2.800.9-3.500.9-.7 0-1.800-.8-3-.8-1.500 0-3 .9-3.800 2.300-1.600 2.800-.4 7 1.200 9.300.8 1.100 1.700 2.400 2.900 2.300 1.200 0 1.600-.7 3-.7s1.800.7 3 .7c1.300 0 2.100-1.100 2.800-2.300.9-1.300 1.300-2.500 1.300-2.600 0 0-2.500-1-2.500-3.800zM14.100 5.800c.6-.800 1.100-1.900.9-3-.9 0-2.100.6-2.800 1.400-.6.7-1.100 1.800-1 2.900 1 .1 2.200-.5 2.900-1.300z" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon size={20} fill>
    <path d="M5 3.600v16.800c0 .5.500.8.900.5l14-8.400a.600.600 0 0 0 0-1L5.900 3.100c-.4-.3-.9 0-.9.500z" />
  </Icon>
);

export const HeartIcon = ({ size = 22 }: { size?: number }) => (
  <Icon size={size} fill>
    <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" />
  </Icon>
);

/** Two people side by side: a party (a voice talk kept however far apart its people walk). */
export const PartyIcon = () => (
  <Icon size={14}>
    <circle cx="8.5" cy="8" r="3" />
    <circle cx="16" cy="9" r="2.500" />
    <path d="M3 19a5.500 5.500 0 0 1 11 0M14.500 14.300a4.500 4.500 0 0 1 6.500 4.700" />
  </Icon>
);

export const CameraIcon = ({ size = 22 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 8.500a2 2 0 0 1 2-2h1.600l1.200-1.800a1 1 0 0 1 .8-.400h4.800a1 1 0 0 1 .8.400l1.200 1.800H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
    <circle cx="12" cy="12.700" r="3.300" />
  </Icon>
);

export const FlipIcon = () => (
  <Icon>
    <path d="M4 9a8 8 0 0 1 14.500-3.200L20 8" />
    <path d="M20 4v4h-4" />
    <path d="M20 15a8 8 0 0 1-14.500 3.200L4 16" />
    <path d="M4 20v-4h4" />
  </Icon>
);
