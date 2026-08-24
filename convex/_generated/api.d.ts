/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accountRecovery from "../accountRecovery.js";
import type * as accountRecoveryStore from "../accountRecoveryStore.js";
import type * as activity from "../activity.js";
import type * as admin from "../admin.js";
import type * as adminMfa from "../adminMfa.js";
import type * as adminOperations from "../adminOperations.js";
import type * as adminPanel from "../adminPanel.js";
import type * as admobSsv from "../admobSsv.js";
import type * as ads from "../ads.js";
import type * as announcements from "../announcements.js";
import type * as appleNotificationHttp from "../appleNotificationHttp.js";
import type * as appleNotifications from "../appleNotifications.js";
import type * as auth from "../auth.js";
import type * as authAvailability from "../authAvailability.js";
import type * as authGuard from "../authGuard.js";
import type * as buyRequests from "../buyRequests.js";
import type * as catalog from "../catalog.js";
import type * as crons from "../crons.js";
import type * as dailyReward from "../dailyReward.js";
import type * as devSeed from "../devSeed.js";
import type * as findDuplicates from "../findDuplicates.js";
import type * as fixDuplicates from "../fixDuplicates.js";
import type * as galleryDashboard from "../galleryDashboard.js";
import type * as galleryDeals from "../galleryDeals.js";
import type * as garageContest from "../garageContest.js";
import type * as http from "../http.js";
import type * as imageProcessing from "../imageProcessing.js";
import type * as inspections from "../inspections.js";
import type * as lib_achievements from "../lib/achievements.js";
import type * as lib_admin from "../lib/admin.js";
import type * as lib_aggregations from "../lib/aggregations.js";
import type * as lib_appleRootCertificates from "../lib/appleRootCertificates.js";
import type * as lib_balance from "../lib/balance.js";
import type * as lib_blocks from "../lib/blocks.js";
import type * as lib_calendar from "../lib/calendar.js";
import type * as lib_catalogSeed from "../lib/catalogSeed.js";
import type * as lib_clientValidators from "../lib/clientValidators.js";
import type * as lib_contest from "../lib/contest.js";
import type * as lib_economy from "../lib/economy.js";
import type * as lib_gallery from "../lib/gallery.js";
import type * as lib_galleryDenorm from "../lib/galleryDenorm.js";
import type * as lib_galleryFollowers from "../lib/galleryFollowers.js";
import type * as lib_imagePolicy from "../lib/imagePolicy.js";
import type * as lib_inspection from "../lib/inspection.js";
import type * as lib_inspectionAccess from "../lib/inspectionAccess.js";
import type * as lib_leveling from "../lib/leveling.js";
import type * as lib_listingLifecycle from "../lib/listingLifecycle.js";
import type * as lib_mappers from "../lib/mappers.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_playerXp from "../lib/playerXp.js";
import type * as lib_players from "../lib/players.js";
import type * as lib_presets from "../lib/presets.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_systemAccounts from "../lib/systemAccounts.js";
import type * as lib_systemGeneration from "../lib/systemGeneration.js";
import type * as lib_systemStats from "../lib/systemStats.js";
import type * as lib_totp from "../lib/totp.js";
import type * as lib_trade from "../lib/trade.js";
import type * as lib_validate from "../lib/validate.js";
import type * as lib_vehicleAvailability from "../lib/vehicleAvailability.js";
import type * as lib_vehicleDamage from "../lib/vehicleDamage.js";
import type * as lib_vehicleLifecycle from "../lib/vehicleLifecycle.js";
import type * as lib_vehicleModelPolicy from "../lib/vehicleModelPolicy.js";
import type * as lib_weeklyLeaderboard from "../lib/weeklyLeaderboard.js";
import type * as lib_xp from "../lib/xp.js";
import type * as listings from "../listings.js";
import type * as messaging from "../messaging.js";
import type * as migrations_backfillListingGalleryFields from "../migrations/backfillListingGalleryFields.js";
import type * as migrations_dedupeVehicleData from "../migrations/dedupeVehicleData.js";
import type * as notifications from "../notifications.js";
import type * as offers from "../offers.js";
import type * as operationalEvents from "../operationalEvents.js";
import type * as players from "../players.js";
import type * as purchases from "../purchases.js";
import type * as push from "../push.js";
import type * as reports from "../reports.js";
import type * as reviews from "../reviews.js";
import type * as store from "../store.js";
import type * as storeVerification from "../storeVerification.js";
import type * as support from "../support.js";
import type * as systemReplenishment from "../systemReplenishment.js";
import type * as transactions from "../transactions.js";
import type * as updateCatalogYears from "../updateCatalogYears.js";
import type * as updateMarketData from "../updateMarketData.js";
import type * as uploadSecurity from "../uploadSecurity.js";
import type * as vehicleModelProcessing from "../vehicleModelProcessing.js";
import type * as vehicleModels from "../vehicleModels.js";
import type * as vehicles from "../vehicles.js";
import type * as watchlist from "../watchlist.js";
import type * as weeklyLeaderboard from "../weeklyLeaderboard.js";
import type * as weeklyMissions from "../weeklyMissions.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accountRecovery: typeof accountRecovery;
  accountRecoveryStore: typeof accountRecoveryStore;
  activity: typeof activity;
  admin: typeof admin;
  adminMfa: typeof adminMfa;
  adminOperations: typeof adminOperations;
  adminPanel: typeof adminPanel;
  admobSsv: typeof admobSsv;
  ads: typeof ads;
  announcements: typeof announcements;
  appleNotificationHttp: typeof appleNotificationHttp;
  appleNotifications: typeof appleNotifications;
  auth: typeof auth;
  authAvailability: typeof authAvailability;
  authGuard: typeof authGuard;
  buyRequests: typeof buyRequests;
  catalog: typeof catalog;
  crons: typeof crons;
  dailyReward: typeof dailyReward;
  devSeed: typeof devSeed;
  findDuplicates: typeof findDuplicates;
  fixDuplicates: typeof fixDuplicates;
  galleryDashboard: typeof galleryDashboard;
  galleryDeals: typeof galleryDeals;
  garageContest: typeof garageContest;
  http: typeof http;
  imageProcessing: typeof imageProcessing;
  inspections: typeof inspections;
  "lib/achievements": typeof lib_achievements;
  "lib/admin": typeof lib_admin;
  "lib/aggregations": typeof lib_aggregations;
  "lib/appleRootCertificates": typeof lib_appleRootCertificates;
  "lib/balance": typeof lib_balance;
  "lib/blocks": typeof lib_blocks;
  "lib/calendar": typeof lib_calendar;
  "lib/catalogSeed": typeof lib_catalogSeed;
  "lib/clientValidators": typeof lib_clientValidators;
  "lib/contest": typeof lib_contest;
  "lib/economy": typeof lib_economy;
  "lib/gallery": typeof lib_gallery;
  "lib/galleryDenorm": typeof lib_galleryDenorm;
  "lib/galleryFollowers": typeof lib_galleryFollowers;
  "lib/imagePolicy": typeof lib_imagePolicy;
  "lib/inspection": typeof lib_inspection;
  "lib/inspectionAccess": typeof lib_inspectionAccess;
  "lib/leveling": typeof lib_leveling;
  "lib/listingLifecycle": typeof lib_listingLifecycle;
  "lib/mappers": typeof lib_mappers;
  "lib/notify": typeof lib_notify;
  "lib/playerXp": typeof lib_playerXp;
  "lib/players": typeof lib_players;
  "lib/presets": typeof lib_presets;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/systemAccounts": typeof lib_systemAccounts;
  "lib/systemGeneration": typeof lib_systemGeneration;
  "lib/systemStats": typeof lib_systemStats;
  "lib/totp": typeof lib_totp;
  "lib/trade": typeof lib_trade;
  "lib/validate": typeof lib_validate;
  "lib/vehicleAvailability": typeof lib_vehicleAvailability;
  "lib/vehicleDamage": typeof lib_vehicleDamage;
  "lib/vehicleLifecycle": typeof lib_vehicleLifecycle;
  "lib/vehicleModelPolicy": typeof lib_vehicleModelPolicy;
  "lib/weeklyLeaderboard": typeof lib_weeklyLeaderboard;
  "lib/xp": typeof lib_xp;
  listings: typeof listings;
  messaging: typeof messaging;
  "migrations/backfillListingGalleryFields": typeof migrations_backfillListingGalleryFields;
  "migrations/dedupeVehicleData": typeof migrations_dedupeVehicleData;
  notifications: typeof notifications;
  offers: typeof offers;
  operationalEvents: typeof operationalEvents;
  players: typeof players;
  purchases: typeof purchases;
  push: typeof push;
  reports: typeof reports;
  reviews: typeof reviews;
  store: typeof store;
  storeVerification: typeof storeVerification;
  support: typeof support;
  systemReplenishment: typeof systemReplenishment;
  transactions: typeof transactions;
  updateCatalogYears: typeof updateCatalogYears;
  updateMarketData: typeof updateMarketData;
  uploadSecurity: typeof uploadSecurity;
  vehicleModelProcessing: typeof vehicleModelProcessing;
  vehicleModels: typeof vehicleModels;
  vehicles: typeof vehicles;
  watchlist: typeof watchlist;
  weeklyLeaderboard: typeof weeklyLeaderboard;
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
