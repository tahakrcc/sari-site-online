import { httpRouter } from 'convex/server';
import { auth } from './auth';
import { admobReward } from './admobSsv';
import { appStoreV2 } from './appleNotificationHttp';
import { adminPhotoUpload, listingPhotoUpload, listingUploadOptions } from './listingUploadHttp';

const http = httpRouter();
auth.addHttpRoutes(http);
http.route({ path: '/admob/reward', method: 'GET', handler: admobReward });
http.route({ path: '/store/apple/notifications/v2', method: 'POST', handler: appStoreV2 });
http.route({ path: '/listing/photo-upload', method: 'POST', handler: listingPhotoUpload });
http.route({ path: '/listing/photo-upload', method: 'OPTIONS', handler: listingUploadOptions });
http.route({ path: '/admin/photo-upload', method: 'POST', handler: adminPhotoUpload });
http.route({ path: '/admin/photo-upload', method: 'OPTIONS', handler: listingUploadOptions });

export default http;
