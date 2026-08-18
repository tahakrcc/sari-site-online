/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activity from "../activity.js";
import type * as admin from "../admin.js";
import type * as adminPanel from "../adminPanel.js";
import type * as announcements from "../announcements.js";
import type * as auctions from "../auctions.js";
import type * as auth from "../auth.js";
import type * as buyRequests from "../buyRequests.js";
import type * as catalog from "../catalog.js";
import type * as crons from "../crons.js";
import type * as dailyReward from "../dailyReward.js";
import type * as devSeed from "../devSeed.js";
import type * as galleryDashboard from "../galleryDashboard.js";
import type * as galleryDeals from "../galleryDeals.js";
import type * as garageContest from "../garageContest.js";
import type * as http from "../http.js";
import type * as inspections from "../inspections.js";
import type * as lib_achievements from "../lib/achievements.js";
import type * as lib_auctionSettle from "../lib/auctionSettle.js";
import type * as lib_balance from "../lib/balance.js";
import type * as lib_blocks from "../lib/blocks.js";
import type * as lib_calendar from "../lib/calendar.js";
import type * as lib_catalogSeed from "../lib/catalogSeed.js";
import type * as lib_contest from "../lib/contest.js";
import type * as lib_gallery from "../lib/gallery.js";
import type * as lib_galleryFollowers from "../lib/galleryFollowers.js";
import type * as lib_inspection from "../lib/inspection.js";
import type * as lib_inspectionAccess from "../lib/inspectionAccess.js";
import type * as lib_leveling from "../lib/leveling.js";
import type * as lib_listingLifecycle from "../lib/listingLifecycle.js";
import type * as lib_mappers from "../lib/mappers.js";
import type * as lib_players from "../lib/players.js";
import type * as lib_presets from "../lib/presets.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_trade from "../lib/trade.js";
import type * as lib_validate from "../lib/validate.js";
import type * as lib_vehicleAvailability from "../lib/vehicleAvailability.js";
import type * as lib_xp from "../lib/xp.js";
import type * as listings from "../listings.js";
import type * as messaging from "../messaging.js";
import type * as notifications from "../notifications.js";
import type * as offers from "../offers.js";
import type * as players from "../players.js";
import type * as promotions from "../promotions.js";
import type * as purchases from "../purchases.js";
import type * as reports from "../reports.js";
import type * as reviews from "../reviews.js";
import type * as seed from "../seed.js";
import type * as transactions from "../transactions.js";
import type * as vehicleModels from "../vehicleModels.js";
import type * as vehicles from "../vehicles.js";
import type * as watchlist from "../watchlist.js";
import type * as weeklyMissions from "../weeklyMissions.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  admin: typeof admin;
  adminPanel: typeof adminPanel;
  announcements: typeof announcements;
  auctions: typeof auctions;
  auth: typeof auth;
  buyRequests: typeof buyRequests;
  catalog: typeof catalog;
  crons: typeof crons;
  dailyReward: typeof dailyReward;
  devSeed: typeof devSeed;
  galleryDashboard: typeof galleryDashboard;
  galleryDeals: typeof galleryDeals;
  garageContest: typeof garageContest;
  http: typeof http;
  inspections: typeof inspections;
  "lib/achievements": typeof lib_achievements;
  "lib/auctionSettle": typeof lib_auctionSettle;
  "lib/balance": typeof lib_balance;
  "lib/blocks": typeof lib_blocks;
  "lib/calendar": typeof lib_calendar;
  "lib/catalogSeed": typeof lib_catalogSeed;
  "lib/contest": typeof lib_contest;
  "lib/gallery": typeof lib_gallery;
  "lib/galleryFollowers": typeof lib_galleryFollowers;
  "lib/inspection": typeof lib_inspection;
  "lib/inspectionAccess": typeof lib_inspectionAccess;
  "lib/leveling": typeof lib_leveling;
  "lib/listingLifecycle": typeof lib_listingLifecycle;
  "lib/mappers": typeof lib_mappers;
  "lib/players": typeof lib_players;
  "lib/presets": typeof lib_presets;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/trade": typeof lib_trade;
  "lib/validate": typeof lib_validate;
  "lib/vehicleAvailability": typeof lib_vehicleAvailability;
  "lib/xp": typeof lib_xp;
  listings: typeof listings;
  messaging: typeof messaging;
  notifications: typeof notifications;
  offers: typeof offers;
  players: typeof players;
  promotions: typeof promotions;
  purchases: typeof purchases;
  reports: typeof reports;
  reviews: typeof reviews;
  seed: typeof seed;
  transactions: typeof transactions;
  vehicleModels: typeof vehicleModels;
  vehicles: typeof vehicles;
  watchlist: typeof watchlist;
  weeklyMissions: typeof weeklyMissions;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
