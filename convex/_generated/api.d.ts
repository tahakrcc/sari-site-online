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
import type * as adminAccess from "../adminAccess.js";
import type * as adminMfa from "../adminMfa.js";
import type * as adminOperations from "../adminOperations.js";
import type * as adminPanel from "../adminPanel.js";
import type * as adminPortalSessions from "../adminPortalSessions.js";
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
import type * as dailyWheel from "../dailyWheel.js";
import type * as devSeed from "../devSeed.js";
import type * as emergencyListings from "../emergencyListings.js";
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
import type * as lib_authProof from "../lib/authProof.js";
import type * as lib_balance from "../lib/balance.js";
import type * as lib_blocks from "../lib/blocks.js";
import type * as lib_calendar from "../lib/calendar.js";
import type * as lib_catalogSeed from "../lib/catalogSeed.js";
import type * as lib_clientValidators from "../lib/clientValidators.js";
import type * as lib_commonCounters from "../lib/commonCounters.js";
import type * as lib_contest from "../lib/contest.js";
import type * as lib_economy from "../lib/economy.js";
import type * as lib_gallery from "../lib/gallery.js";
import type * as lib_galleryDealCancellation from "../lib/galleryDealCancellation.js";
import type * as lib_galleryDenorm from "../lib/galleryDenorm.js";
import type * as lib_galleryFollowers from "../lib/galleryFollowers.js";
import type * as lib_imagePolicy from "../lib/imagePolicy.js";
import type * as lib_inspection from "../lib/inspection.js";
import type * as lib_inspectionAccess from "../lib/inspectionAccess.js";
import type * as lib_leveling from "../lib/leveling.js";
import type * as lib_listingLifecycle from "../lib/listingLifecycle.js";
import type * as lib_listingReportCleanup from "../lib/listingReportCleanup.js";
import type * as lib_listingSellerStats from "../lib/listingSellerStats.js";
import type * as lib_mappers from "../lib/mappers.js";
import type * as lib_metrics from "../lib/metrics.js";
import type * as lib_notificationFanout from "../lib/notificationFanout.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_playerModerationJobs from "../lib/playerModerationJobs.js";
import type * as lib_playerXp from "../lib/playerXp.js";
import type * as lib_players from "../lib/players.js";
import type * as lib_presets from "../lib/presets.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_systemAccounts from "../lib/systemAccounts.js";
import type * as lib_systemGeneration from "../lib/systemGeneration.js";
import type * as lib_systemStats from "../lib/systemStats.js";
import type * as lib_trade from "../lib/trade.js";
import type * as lib_validate from "../lib/validate.js";
import type * as lib_vehicleAvailability from "../lib/vehicleAvailability.js";
import type * as lib_vehicleDamage from "../lib/vehicleDamage.js";
import type * as lib_vehicleLifecycle from "../lib/vehicleLifecycle.js";
import type * as lib_vehicleModelPolicy from "../lib/vehicleModelPolicy.js";
import type * as lib_vehicleOwnershipEvents from "../lib/vehicleOwnershipEvents.js";
import type * as lib_weeklyLeaderboard from "../lib/weeklyLeaderboard.js";
import type * as lib_weeklyMissionMetrics from "../lib/weeklyMissionMetrics.js";
import type * as lib_xp from "../lib/xp.js";
import type * as listingEdits from "../listingEdits.js";
import type * as listings from "../listings.js";
import type * as messageCenter from "../messageCenter.js";
import type * as messaging from "../messaging.js";
import type * as migrations_backfillCommonCounters from "../migrations/backfillCommonCounters.js";
import type * as migrations_backfillListingGalleryFields from "../migrations/backfillListingGalleryFields.js";
import type * as migrations_backfillListingSearchTokens from "../migrations/backfillListingSearchTokens.js";
import type * as migrations_backfillListingSellerStats from "../migrations/backfillListingSellerStats.js";
import type * as migrations_backfillMarketCategoryCounts from "../migrations/backfillMarketCategoryCounts.js";
import type * as migrations_backfillOperationalMetrics from "../migrations/backfillOperationalMetrics.js";
import type * as migrations_backfillTransactionDenorm from "../migrations/backfillTransactionDenorm.js";
import type * as migrations_backfillVehicleEventPlayers from "../migrations/backfillVehicleEventPlayers.js";
import type * as migrations_backfillVehicleLifecycle from "../migrations/backfillVehicleLifecycle.js";
import type * as migrations_backfillVehicleOwnershipSummaries from "../migrations/backfillVehicleOwnershipSummaries.js";
import type * as migrations_backfillVehicleSearchText from "../migrations/backfillVehicleSearchText.js";
import type * as migrations_dedupeVehicleData from "../migrations/dedupeVehicleData.js";
import type * as migrations_fixAdminOwnershipHistory from "../migrations/fixAdminOwnershipHistory.js";
import type * as migrations_initializeEmergencyListings from "../migrations/initializeEmergencyListings.js";
import type * as migrations_normalizeMarketMessages from "../migrations/normalizeMarketMessages.js";
import type * as migrations_operationalMetricsJobs from "../migrations/operationalMetricsJobs.js";
import type * as migrations_rebuildMarketAggregations from "../migrations/rebuildMarketAggregations.js";
import type * as migrations_recomputePlayerProgression from "../migrations/recomputePlayerProgression.js";
import type * as migrations_safeTransition from "../migrations/safeTransition.js";
import type * as migrations_seedScrapyardTestVehicles from "../migrations/seedScrapyardTestVehicles.js";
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
import type * as testSignupProof from "../testSignupProof.js";
import type * as tradeOffers from "../tradeOffers.js";
import type * as transactions from "../transactions.js";
import type * as uploadSecurity from "../uploadSecurity.js";
import type * as vehicleModelProcessing from "../vehicleModelProcessing.js";
import type * as vehicleModels from "../vehicleModels.js";
import type * as vehicleOwnership from "../vehicleOwnership.js";
import type * as vehicles from "../vehicles.js";
import type * as watchlist from "../watchlist.js";
import type * as weeklyLeaderboard from "../weeklyLeaderboard.js";
import type * as weeklyMissionMetrics from "../weeklyMissionMetrics.js";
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
  adminAccess: typeof adminAccess;
  adminMfa: typeof adminMfa;
  adminOperations: typeof adminOperations;
  adminPanel: typeof adminPanel;
  adminPortalSessions: typeof adminPortalSessions;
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
  dailyWheel: typeof dailyWheel;
  devSeed: typeof devSeed;
  emergencyListings: typeof emergencyListings;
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
  "lib/authProof": typeof lib_authProof;
  "lib/balance": typeof lib_balance;
  "lib/blocks": typeof lib_blocks;
  "lib/calendar": typeof lib_calendar;
  "lib/catalogSeed": typeof lib_catalogSeed;
  "lib/clientValidators": typeof lib_clientValidators;
  "lib/commonCounters": typeof lib_commonCounters;
  "lib/contest": typeof lib_contest;
  "lib/economy": typeof lib_economy;
  "lib/gallery": typeof lib_gallery;
  "lib/galleryDealCancellation": typeof lib_galleryDealCancellation;
  "lib/galleryDenorm": typeof lib_galleryDenorm;
  "lib/galleryFollowers": typeof lib_galleryFollowers;
  "lib/imagePolicy": typeof lib_imagePolicy;
  "lib/inspection": typeof lib_inspection;
  "lib/inspectionAccess": typeof lib_inspectionAccess;
  "lib/leveling": typeof lib_leveling;
  "lib/listingLifecycle": typeof lib_listingLifecycle;
  "lib/listingReportCleanup": typeof lib_listingReportCleanup;
  "lib/listingSellerStats": typeof lib_listingSellerStats;
  "lib/mappers": typeof lib_mappers;
  "lib/metrics": typeof lib_metrics;
  "lib/notificationFanout": typeof lib_notificationFanout;
  "lib/notify": typeof lib_notify;
  "lib/playerModerationJobs": typeof lib_playerModerationJobs;
  "lib/playerXp": typeof lib_playerXp;
  "lib/players": typeof lib_players;
  "lib/presets": typeof lib_presets;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/systemAccounts": typeof lib_systemAccounts;
  "lib/systemGeneration": typeof lib_systemGeneration;
  "lib/systemStats": typeof lib_systemStats;
  "lib/trade": typeof lib_trade;
  "lib/validate": typeof lib_validate;
  "lib/vehicleAvailability": typeof lib_vehicleAvailability;
  "lib/vehicleDamage": typeof lib_vehicleDamage;
  "lib/vehicleLifecycle": typeof lib_vehicleLifecycle;
  "lib/vehicleModelPolicy": typeof lib_vehicleModelPolicy;
  "lib/vehicleOwnershipEvents": typeof lib_vehicleOwnershipEvents;
  "lib/weeklyLeaderboard": typeof lib_weeklyLeaderboard;
  "lib/weeklyMissionMetrics": typeof lib_weeklyMissionMetrics;
  "lib/xp": typeof lib_xp;
  listingEdits: typeof listingEdits;
  listings: typeof listings;
  messageCenter: typeof messageCenter;
  messaging: typeof messaging;
  "migrations/backfillCommonCounters": typeof migrations_backfillCommonCounters;
  "migrations/backfillListingGalleryFields": typeof migrations_backfillListingGalleryFields;
  "migrations/backfillListingSearchTokens": typeof migrations_backfillListingSearchTokens;
  "migrations/backfillListingSellerStats": typeof migrations_backfillListingSellerStats;
  "migrations/backfillMarketCategoryCounts": typeof migrations_backfillMarketCategoryCounts;
  "migrations/backfillOperationalMetrics": typeof migrations_backfillOperationalMetrics;
  "migrations/backfillTransactionDenorm": typeof migrations_backfillTransactionDenorm;
  "migrations/backfillVehicleEventPlayers": typeof migrations_backfillVehicleEventPlayers;
  "migrations/backfillVehicleLifecycle": typeof migrations_backfillVehicleLifecycle;
  "migrations/backfillVehicleOwnershipSummaries": typeof migrations_backfillVehicleOwnershipSummaries;
  "migrations/backfillVehicleSearchText": typeof migrations_backfillVehicleSearchText;
  "migrations/dedupeVehicleData": typeof migrations_dedupeVehicleData;
  "migrations/fixAdminOwnershipHistory": typeof migrations_fixAdminOwnershipHistory;
  "migrations/initializeEmergencyListings": typeof migrations_initializeEmergencyListings;
  "migrations/normalizeMarketMessages": typeof migrations_normalizeMarketMessages;
  "migrations/operationalMetricsJobs": typeof migrations_operationalMetricsJobs;
  "migrations/rebuildMarketAggregations": typeof migrations_rebuildMarketAggregations;
  "migrations/recomputePlayerProgression": typeof migrations_recomputePlayerProgression;
  "migrations/safeTransition": typeof migrations_safeTransition;
  "migrations/seedScrapyardTestVehicles": typeof migrations_seedScrapyardTestVehicles;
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
  testSignupProof: typeof testSignupProof;
  tradeOffers: typeof tradeOffers;
  transactions: typeof transactions;
  uploadSecurity: typeof uploadSecurity;
  vehicleModelProcessing: typeof vehicleModelProcessing;
  vehicleModels: typeof vehicleModels;
  vehicleOwnership: typeof vehicleOwnership;
  vehicles: typeof vehicles;
  watchlist: typeof watchlist;
  weeklyLeaderboard: typeof weeklyLeaderboard;
  weeklyMissionMetrics: typeof weeklyMissionMetrics;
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
