import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { READING_SPEED } from "./constants";

const JAPANESE_CHAR =
  /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー]/gu;

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date): string {
  try {
    return new Date(date).toLocaleDateString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch (error) {
    console.error("Error formatting date:", error);
    return "日付不明";
  }
}

export function formatDateShort(date: string | Date): string {
  try {
    return new Date(date).toLocaleDateString("ja-JP", {
      month: "short",
      day: "numeric",
    });
  } catch (error) {
    console.error("Error formatting short date:", error);
    return "不明";
  }
}

export function calculateReadingTime(content: string): number {
  try {
    // コードブロック・URL・HTML タグは読む文字数に含めない
    const text = content
      .replace(/^(```|~~~)[\s\S]*?^\1/gm, " ")
      .replace(/https?:\/\/[^\s)>"]+/g, " ")
      .replace(/<\/?[a-z][^>]*>/gi, " ");
    const japaneseChars = text.match(JAPANESE_CHAR)?.length ?? 0;
    const words =
      text.replace(JAPANESE_CHAR, " ").match(/[\p{L}\p{N}][\p{L}\p{N}_'.-]*/gu)
        ?.length ?? 0;
    const minutes =
      japaneseChars / READING_SPEED.japaneseCharsPerMinute +
      words / READING_SPEED.wordsPerMinute;
    return Math.max(1, Math.ceil(minutes));
  } catch (error) {
    console.error("Error calculating reading time:", error);
    return 1;
  }
}

export function truncateText(text: string, maxLength: number): string {
  try {
    if (text.length <= maxLength) return text;
    return text.slice(0, maxLength).trim() + "...";
  } catch (error) {
    console.error("Error truncating text:", error);
    return text;
  }
}

export function slugify(text: string): string {
  try {
    return text
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  } catch (error) {
    console.error("Error slugifying text:", error);
    return text;
  }
}

// Generate slug for heading IDs (simpler version)
export function generateSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{M}\p{N}_-]/gu, "");
}

export function generateOgImageUrl(title: string): string {
  try {
    const params = new URLSearchParams({
      title,
      theme: "light",
    });
    return `/api/og?${params.toString()}`;
  } catch (error) {
    console.error("Error generating OG image URL:", error);
    return "/og-default.jpg";
  }
}
