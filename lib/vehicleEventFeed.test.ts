import { describe, expect, test } from 'vitest';

import { normalizeVehicleEventFeed } from './vehicleEventFeed';

describe('normalizeVehicleEventFeed', () => {
  test('tekilleştirir ve bütün yüklenmiş olayları yeniden eskiye sıralar', () => {
    const newest = { _id: 'event-new', _creationTime: 300, title: 'Yeni' };
    const oldest = { _id: 'event-old', _creationTime: 100, title: 'Eski' };
    const middle = { _id: 'event-mid', _creationTime: 200, title: 'Orta' };

    expect(normalizeVehicleEventFeed([oldest, newest, middle, newest])).toEqual([
      newest,
      middle,
      oldest,
    ]);
  });

  test('aynı zamanlı olaylarda sabit bir sıralama kullanır', () => {
    const result = normalizeVehicleEventFeed([
      { _id: 'event-a', _creationTime: 100 },
      { _id: 'event-b', _creationTime: 100 },
    ]);

    expect(result.map((event) => event._id)).toEqual(['event-b', 'event-a']);
  });
});
