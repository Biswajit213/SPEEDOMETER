/**
 * GPS Service for accurate speed calculation
 * Uses HTML5 Geolocation API with high accuracy settings
 */

class GPSService {
  constructor() {
    this.watchId = null;
    this.lastPosition = null;
    this.lastTimestamp = null;
    this.speedHistory = [];
    this.maxHistorySize = 5; // Keep last 5 speed readings for smoothing
  }

  /**
   * Start watching GPS position with high accuracy
   * @param {Function} onSpeedUpdate - Callback function for speed updates
   * @param {Function} onError - Callback function for errors
   */
  startWatching(onSpeedUpdate, onError) {
    if (!navigator.geolocation) {
      onError(new Error('Geolocation is not supported by this browser'));
      return false;
    }

    const options = {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 1000 // Cache position for max 1 second
    };

    this.watchId = navigator.geolocation.watchPosition(
      (position) => {
        const speed = this.calculateSpeed(position);
        onSpeedUpdate(speed, position);
      },
      (error) => {
        onError(this.handleGeolocationError(error));
      },
      options
    );

    return true;
  }

  /**
   * Stop watching GPS position
   */
  stopWatching() {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.reset();
  }

  /**
   * Calculate speed based on position changes
   * @param {GeolocationPosition} position - Current GPS position
   * @returns {number} Speed in km/h
   */
  calculateSpeed(position) {
    const currentTimestamp = position.timestamp;

    // If we have GPS speed from the device, use it (more accurate)
    if (position.coords.speed !== null && position.coords.speed !== undefined) {
      const speedKmh = position.coords.speed * 3.6; // Convert m/s to km/h
      this.addToSpeedHistory(speedKmh);
      return this.getSmoothedSpeed();
    }

    // Otherwise, calculate speed from position changes
    if (this.lastPosition && this.lastTimestamp) {
      const distance = this.calculateDistance(
        this.lastPosition.coords.latitude,
        this.lastPosition.coords.longitude,
        position.coords.latitude,
        position.coords.longitude
      );

      const timeDiff = (currentTimestamp - this.lastTimestamp) / 1000; // Convert to seconds

      if (timeDiff > 0) {
        const speedMs = distance / timeDiff; // Speed in m/s
        const speedKmh = speedMs * 3.6; // Convert to km/h
        this.addToSpeedHistory(speedKmh);
      }
    }

    this.lastPosition = position;
    this.lastTimestamp = currentTimestamp;

    return this.getSmoothedSpeed();
  }

  /**
   * Calculate distance between two GPS coordinates using Haversine formula
   * @param {number} lat1 - Latitude of first point
   * @param {number} lon1 - Longitude of first point
   * @param {number} lat2 - Latitude of second point
   * @param {number} lon2 - Longitude of second point
   * @returns {number} Distance in meters
   */
  calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000; // Earth's radius in meters
    const dLat = this.toRadians(lat2 - lat1);
    const dLon = this.toRadians(lon2 - lon1);
    
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRadians(lat1)) * Math.cos(this.toRadians(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    
    return R * c; // Distance in meters
  }

  /**
   * Convert degrees to radians
   * @param {number} degrees - Angle in degrees
   * @returns {number} Angle in radians
   */
  toRadians(degrees) {
    return degrees * (Math.PI / 180);
  }

  /**
   * Add speed reading to history for smoothing
   * @param {number} speed - Speed in km/h
   */
  addToSpeedHistory(speed) {
    this.speedHistory.push(speed);
    if (this.speedHistory.length > this.maxHistorySize) {
      this.speedHistory.shift();
    }
  }

  /**
   * Get smoothed speed from recent readings
   * @returns {number} Smoothed speed in km/h
   */
  getSmoothedSpeed() {
    if (this.speedHistory.length === 0) return 0;

    // Use median for better noise filtering
    const sortedSpeeds = [...this.speedHistory].sort((a, b) => a - b);
    const mid = Math.floor(sortedSpeeds.length / 2);
    
    if (sortedSpeeds.length % 2 === 0) {
      return (sortedSpeeds[mid - 1] + sortedSpeeds[mid]) / 2;
    } else {
      return sortedSpeeds[mid];
    }
  }

  /**
   * Handle geolocation errors
   * @param {GeolocationPositionError} error - Geolocation error
   * @returns {Error} Formatted error
   */
  handleGeolocationError(error) {
    switch (error.code) {
      case error.PERMISSION_DENIED:
        return new Error('GPS access denied by user');
      case error.POSITION_UNAVAILABLE:
        return new Error('GPS position unavailable');
      case error.TIMEOUT:
        return new Error('GPS request timed out');
      default:
        return new Error('Unknown GPS error occurred');
    }
  }

  /**
   * Reset service state
   */
  reset() {
    this.lastPosition = null;
    this.lastTimestamp = null;
    this.speedHistory = [];
  }

  /**
   * Check if GPS is currently being watched
   * @returns {boolean} True if watching GPS
   */
  isWatching() {
    return this.watchId !== null;
  }

  /**
   * Get current accuracy information
   * @returns {Object} Accuracy information
   */
  getAccuracyInfo() {
    if (!this.lastPosition) return null;

    return {
      accuracy: this.lastPosition.coords.accuracy,
      altitude: this.lastPosition.coords.altitude,
      altitudeAccuracy: this.lastPosition.coords.altitudeAccuracy,
      heading: this.lastPosition.coords.heading,
      speedAccuracy: this.lastPosition.coords.speed !== null ? 'GPS' : 'Calculated',
      latitude: this.lastPosition.coords.latitude,
      longitude: this.lastPosition.coords.longitude,
      timestamp: this.lastPosition.timestamp
    };
  }

  /**
   * Get current location coordinates
   * @returns {Object|null} Location coordinates
   */
  getCurrentLocation() {
    if (!this.lastPosition) return null;
    
    return {
      latitude: this.lastPosition.coords.latitude,
      longitude: this.lastPosition.coords.longitude,
      accuracy: this.lastPosition.coords.accuracy,
      timestamp: this.lastPosition.timestamp
    };
  }

  /**
   * Format coordinates for display
   * @param {number} lat - Latitude
   * @param {number} lng - Longitude
   * @returns {string} Formatted coordinates
   */
  formatCoordinates(lat, lng) {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lngDir = lng >= 0 ? 'E' : 'W';
    
    return `${Math.abs(lat).toFixed(6)}°${latDir}, ${Math.abs(lng).toFixed(6)}°${lngDir}`;
  }

  /**
   * Get distance to a target location
   * @param {number} targetLat - Target latitude
   * @param {number} targetLng - Target longitude
   * @returns {number|null} Distance in meters
   */
  getDistanceToTarget(targetLat, targetLng) {
    if (!this.lastPosition) return null;
    
    return this.calculateDistance(
      this.lastPosition.coords.latitude,
      this.lastPosition.coords.longitude,
      targetLat,
      targetLng
    );
  }
}

export default GPSService;