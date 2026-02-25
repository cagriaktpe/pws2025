// Utility functions for distance calculations

/**
 * Calculate the straight-line distance between two points on Earth using the Haversine formula
 * @param lat1 Latitude of first point
 * @param lon1 Longitude of first point
 * @param lat2 Latitude of second point
 * @param lon2 Longitude of second point
 * @returns Distance in meters
 */
export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // Earth's radius in meters
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Estimate walking time based on straight-line distance
 * Assumes average walking speed of 5 km/h and adds 30% for realistic routing
 * @param distanceMeters Distance in meters
 * @returns Estimated walking time in seconds
 */
export function estimateWalkingTime(distanceMeters: number): number {
  const walkingSpeedKmh = 5;
  const routingFactor = 1.3; // Add 30% for non-straight routes
  const adjustedDistance = distanceMeters * routingFactor;
  const hours = (adjustedDistance / 1000) / walkingSpeedKmh;
  return hours * 3600; // Convert to seconds
}
