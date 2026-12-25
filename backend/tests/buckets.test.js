const { bucketOf, pointsFor } = require('../services/buckets');

describe('bucketOf', () => {
  test('0 to 5 runs is the 0-5 bucket', () => {
    expect(bucketOf(0)).toBe('0-5');
    expect(bucketOf(5)).toBe('0-5');
  });

  test('6 to 10 runs is the 6-10 bucket', () => {
    expect(bucketOf(6)).toBe('6-10');
    expect(bucketOf(10)).toBe('6-10');
  });

  test('11 or more runs is the 11+ bucket', () => {
    expect(bucketOf(11)).toBe('11+');
    expect(bucketOf(36)).toBe('11+');
  });
});

describe('pointsFor', () => {
  test('exact bucket gives 10 points', () => {
    expect(pointsFor('0-5', '0-5')).toBe(10);
    expect(pointsFor('6-10', '6-10')).toBe(10);
    expect(pointsFor('11+', '11+')).toBe(10);
  });

  test('neighbouring bucket gives 3 points, in either direction', () => {
    expect(pointsFor('0-5', '6-10')).toBe(3);
    expect(pointsFor('6-10', '0-5')).toBe(3);
    expect(pointsFor('6-10', '11+')).toBe(3);
    expect(pointsFor('11+', '6-10')).toBe(3);
  });

  test('two buckets away gives 0 points', () => {
    expect(pointsFor('0-5', '11+')).toBe(0);
    expect(pointsFor('11+', '0-5')).toBe(0);
  });
});