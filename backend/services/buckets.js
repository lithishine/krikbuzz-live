const BUCKETS = ['0-5', '6-10', '11+'];

function bucketOf(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function pointsFor(predicted, actual) {
  const gap = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (gap === 0) return 10;
  if (gap === 1) return 3;
  return 0;
}

module.exports = { BUCKETS, bucketOf, pointsFor };