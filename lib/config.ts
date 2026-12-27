import { LIMITS } from "./constants";

export const siteConfig = {
  name: "Daichi Furiya",
  title: "ポートフォリオ",
  siteName: "wasabeef.jp",
  description: "Google Developers Expert for Android。ポートフォリオサイト。",
  url: "https://wasabeef.jp",
  ogImage: {
    url: "https://wasabeef.jp/avatar.jpg",
    width: 400,
    height: 400,
  },
  author: {
    name: "Wasabeef / Daichi Furiya",
    title: "Software Engineer",
    bio: "Google Developers Expert for Android.",
    avatar: "/avatar.jpg",
  },
  social: {
    github: "https://github.com/wasabeef",
    linkedin: "https://linkedin.com/in/wasabeef",
    twitter: "https://x.com/wasabeef_jp",
    medium: "http://wasabeef.medium.com/",
    speakerdeck: "https://speakerdeck.com/wasabeef",
    website: "https://wasabeef.jp",
  },
  blog: {
    postsPerPage: LIMITS.postsPerPage,
  },
} as const;

export const RSS_ALTERNATE_TYPES = {
  "application/rss+xml": [
    { url: "/rss.xml", title: `${siteConfig.title} RSS Feed` },
  ],
};

export type SiteConfig = typeof siteConfig;
