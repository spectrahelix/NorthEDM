// The Apps and Tools directory. Add a tool here and it appears on
// /apps-and-tools; the menu links to the directory, not to each tool.
export type AppTool = {
  id: string;
  title: string;
  href: string;
  description: string;
  category: string;
};

export const APP_TOOLS: AppTool[] = [
  {
    id: "festdash",
    title: "FestDash",
    href: "/festdash",
    description:
      "Order crafts, clothing, gear and supplies from the vendors at your festival. A runner brings it to your campsite, or you pick it up, and a 4-digit code confirms the handover.",
    category: "Festival delivery",
  },
  {
    id: "festeats",
    title: "FestEats",
    href: "/festeats",
    description:
      "Order food and drinks from the vendors at your festival. A runner brings it to your campsite, or you pick it up, and a 4-digit code confirms the handover.",
    category: "Festival food",
  },
  {
    id: "rescue",
    title: "Rescue Button",
    href: "/rescue",
    description:
      "When responders are on duty at your festival, one press sends them your location. Free to use. In an emergency, call 911.",
    category: "Safety",
  },
  {
    id: "astrology-hebrew-numerology",
    title: "Astrology and Hebrew Numerology Calculator",
    href: "/apps-and-tools/astrology-hebrew-numerology",
    description:
      "Explore birth charts, Hebrew birthdays, name meanings, and gematria. Create a PDF to keep or share.",
    category: "Astrology and Numerology",
  },
];
