// SPDX-License-Identifier: GPL-3.0-only
// Adapted from ShotHeadman/mdcz e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be.
// mgstage.ts + helpers.ts; provenance and modifications: ../docs/MDCZ-REUSE.md.
import type {CheerioAPI} from 'cheerio';
import {uniqueStrings,extractText,parseDate,toAbsoluteUrl} from './mdcz-pages.mjs';
const MGSTAGE_BASE_URL="https://www.mgstage.com";
type CheerioInput=Parameters<CheerioAPI>[0];
const buildLabelSelectors = (label: string): string[] => {
  return [
    `th:contains('${label}') + td`,
    `td:contains('${label}') + td`,
    `span:contains('${label}') + p`,
    `span:contains('${label}') + *`,
    `strong:contains('${label}') + a`,
    `strong:contains('${label}') + *`,
  ];
};


export const extractByLabels = ($: CheerioAPI, labels: string[]): string | undefined => {
  for (const label of labels) {
    for (const selector of buildLabelSelectors(label)) {
      const value = extractText($, selector);
      if (value) {
        return value;
      }
    }
  }

  return undefined;
};

export const extractByLabel = ($: CheerioAPI, label: string): string | undefined => {
  return extractByLabels($, [label]);
};

export function parseMgstageDetail($:CheerioAPI){
    const titleRaw = extractText($, "h1.tag") ?? extractText($, "title");
    if (!titleRaw) {
      return null;
    }

    const title = titleRaw.replace(/\s*-\s*MGS動画\s*$/u, "").trim();
    if (!title) {
      return null;
    }

    const number = extractByLabel($, "品番") ?? "";
    const releaseDate = parseDate(extractByLabel($, "配信開始日") ?? extractByLabel($, "発売日")) ?? undefined;
    const studio = extractByLabel($, "メーカー");
    const publisher = extractByLabel($, "レーベル");
    const series = extractByLabel($, "シリーズ");

    const actors = uniqueStrings(
      $("a[href*='/search/cSearch.php?tag_id='], a[href*='/search/cSearch.php?actor[]=']")
        .toArray()
        .map((element: CheerioInput) => $(element).text().trim())
        .filter((name: string) => name.length > 0),
    );

    const genres = uniqueStrings(
      $("a[href*='/search/cSearch.php?genre='], a[href*='/search/cSearch.php?genre[]=']")
        .toArray()
        .map((element: CheerioInput) => $(element).text().trim())
        .filter((name: string) => name.length > 0),
    );

    const plot = $("p.txt.introduction").text().trim() || undefined;

    const thumbUrl = $("a.enlarge_image").first().attr("href") ?? $("img.enlarge_image").first().attr("src");
    const thumbUrlAbsolute = thumbUrl ? toAbsoluteUrl(MGSTAGE_BASE_URL, thumbUrl) : undefined;

    const sceneImages = $("a.sample_image")
      .toArray()
      .map((element: CheerioInput) => $(element).attr("href"))
      .filter((href: string | undefined): href is string => Boolean(href))
      .map((href: string) => toAbsoluteUrl(MGSTAGE_BASE_URL, href))
      .filter((url): url is string => Boolean(url));

    const ratingText = extractText($, "span.review_average") ?? extractByLabel($, "評価");
    const ratingValue = ratingText ? Number.parseFloat(ratingText) : undefined;
    const rating = Number.isFinite(ratingValue) ? ratingValue : undefined;

    return {
      title,
      number,
      actors,
      genres,
      studio,
      director: undefined,
      publisher,
      series,
      plot,
      release_date: releaseDate,
      rating,
      ratingText,
      thumb_url: thumbUrlAbsolute,
      poster_url: undefined,
      fanart_url: undefined,
      scene_images: sceneImages,
      trailer_url: undefined,
      website: "mgstage",
    };
}
