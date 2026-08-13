import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// Süresi dolan açık artırmaları dakikada bir sonuçlandır.
crons.interval('settle due auctions', { minutes: 1 }, internal.auctions.settleDue, {});

// Süresi biten garaj yarışmalarını saatte bir sonuçlandır.
crons.interval('finalize garage contest', { hours: 1 }, internal.garageContest.finalizeDue, {});

// Eski bildirimleri günde bir temizle (tablo sınırsız büyümesin).
crons.interval('prune old notifications', { hours: 24 }, internal.notifications.pruneOld, {});

// Süresi biten kiralamaları saatte bir iade et (hasar zarı + depozito çözümü).
crons.interval('settle rental returns', { hours: 1 }, internal.rentals.settleDueReturns, {});

// Süresi dolan galeri alım taleplerini saatte bir kapat.
crons.interval('expire buy requests', { hours: 1 }, internal.buyRequests.expireDue, {});

export default crons;
