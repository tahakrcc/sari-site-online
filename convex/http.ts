import { httpRouter } from 'convex/server';
import { auth } from './auth';
import { admobReward } from './admobSsv';
import { appStoreV2 } from './appleNotificationHttp';

const http = httpRouter();
auth.addHttpRoutes(http);
http.route({ path: '/admob/reward', method: 'GET', handler: admobReward });
http.route({ path: '/store/apple/notifications/v2', method: 'POST', handler: appStoreV2 });

export default http;
