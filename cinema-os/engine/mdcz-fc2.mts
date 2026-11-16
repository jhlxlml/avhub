// SPDX-License-Identifier: GPL-3.0-only
// ShotHeadman/mdcz e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be.
// Adapted fc2.ts, BaseFc2Crawler.ts and helpers.ts. See ../docs/MDCZ-REUSE.md.
import type {CheerioAPI} from 'cheerio';
import {normalizeText,uniqueStrings,parseDate,toAbsoluteUrl} from './mdcz-pages.mjs';
export const pageIdentityUrl = ($: CheerioAPI): string =>
  $("link[rel='canonical']").first().attr("href") ?? $("meta[property='og:url']").first().attr("content") ?? "";


export const normalizeFc2Number = (value: string): string => {
  return value
    .toUpperCase()
    .replace(/^FC2[\s_-]*(?:PPV[\s_-]*)?/u, "")
    .trim();
};

export const parseClockDurationToSeconds = (value: string | undefined): number | undefined => {
  if (!value) {
    return undefined;
  }

  const matched = normalizeText(value).match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/u);
  if (!matched) {
    return undefined;
  }

  const hours = Number.parseInt(matched[1] ?? "0", 10);
  const minutes = Number.parseInt(matched[2], 10);
  const seconds = Number.parseInt(matched[3], 10);
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : undefined;
};


const FC2_NOT_FOUND_MARKERS = [
  "お探しの商品が見つかりません",
  "We couldn't find any products that match your search",
] as const;

const BASE_URL = "https://adult.contents.fc2.com";

const extractSellerName = ($: CheerioAPI): string | undefined => {
  const sellerFromProfileLink = $("div[data-section='userInfo']")
    .first()
    .find("a[href*='/users/']")
    .toArray()
    .map((element) => normalizeText($(element).text()))
    .find((value) => Boolean(value));

  if (sellerFromProfileLink) {
    return sellerFromProfileLink;
  }

  const legacySeller = normalizeText($("div.col-8").first().text());
  return legacySeller || undefined;
};

const extractGenres = ($: CheerioAPI): string[] => {
  return uniqueStrings([
    ...$("p.card-text a[href*='/tag/']")
      .toArray()
      .map((element) => $(element).text().trim()),
    ...$("section.items_article_TagArea a[data-tag], section.items_article_TagArea a[href*='tag=']")
      .toArray()
      .map((element) => $(element).attr("data-tag") ?? $(element).text().trim()),
  ]);
};

const extractReleaseDate = ($: CheerioAPI): string | undefined => {
  const legacyDate = parseDate($("div.items_article_Releasedate p").first().text());
  if (legacyDate) {
    return legacyDate;
  }

  // The sale date label follows the page language (販売日, Sale Day), so match its YYYY/MM/DD value instead.
  const salesDateText = $("div.items_article_softDevice p")
    .toArray()
    .map((element) => normalizeText($(element).text()))
    .find((value) => /\d{4}\/\d{1,2}\/\d{1,2}/u.test(value));

  return parseDate(salesDateText);
};

export const isFc2NotFoundPage = ($: CheerioAPI): boolean => {
  const titleText = normalizeText($("title").first().text());
  const pageText = normalizeText($.root().text());
  return FC2_NOT_FOUND_MARKERS.some((marker) => titleText.includes(marker) || pageText.includes(marker));
};


function buildFc2Data(fields: {
    number: string;
    title: string;
    actors?: string[];
    studio?: string;
    genres?: string[];
    thumbUrl?: string;
    posterUrl?: string;
    plot?: string;
    releaseDate?: string;
    durationSeconds?: number;
    rating?: number;
    sceneImageUrls?: string[];
    trailerUrl?: string;
  }){
    const studio = fields.studio || undefined;

    return {
      title: fields.title,
      number: fields.number ? `FC2-PPV-${normalizeFc2Number(fields.number)}` : "",
      actors: fields.actors ?? [],
      genres: fields.genres ?? [],
      studio,
      director: undefined,
      publisher: undefined,
      series: undefined,
      plot: fields.plot,
      release_date: fields.releaseDate,
      durationSeconds: fields.durationSeconds,
      rating: fields.rating,
      thumb_url: fields.thumbUrl,
      poster_url: fields.posterUrl,
      fanart_url: undefined,
      scene_images: fields.sceneImageUrls ?? [],
      trailer_url: fields.trailerUrl,
      website: "fc2",
    };
}

export function parseFc2Detail($:CheerioAPI){
    // FC2 hides a scraper watermark inside the title with an inline-styled element; seller titles are plain text.
    const heading = $("div[data-section='userInfo'] h3").first();
    heading.find("[style]").remove();
    const title = heading.text().trim();
    if (!title) {
      return null;
    }

    const thumb = $("ul.items_article_SampleImagesArea li a").first().attr("href");
    const thumbUrl = toAbsoluteUrl(BASE_URL, thumb);
    const posterUrl = toAbsoluteUrl(BASE_URL, $("div.items_article_MainitemThumb img").first().attr("src"));
    const genres = extractGenres($);

    const studio = extractSellerName($);

    const number =
      $(".items_article_softDevice")
        .text()
        .match(/FC2[\s-]*(?:PPV[\s-]*)?(\d+)/iu)?.[1] ??
      pageIdentityUrl($).match(/\/article\/(\d+)\//u)?.[1] ??
      "";
    return {...buildFc2Data({
      number,
      title,
      studio,
      genres,
      thumbUrl,
      posterUrl,
      plot: $("meta[name='description']").attr("content")?.trim(),
      releaseDate: extractReleaseDate($),
      durationSeconds: parseClockDurationToSeconds(
        $("div.items_article_MainitemThumb p.items_article_info").first().text(),
      ),
      sceneImageUrls: $("ul.items_article_SampleImagesArea li a")
        .toArray()
        .map((element) => toAbsoluteUrl(BASE_URL, $(element).attr("href")))
        .filter((value): value is string => Boolean(value)),
    }),original_cover_url:toAbsoluteUrl(BASE_URL,$("meta[property='og:image']").first().attr("content"))};
}
