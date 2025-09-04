/**
 * Location Service for address lookup and location features
 * Handles reverse geocoding and location sharing
 */

class LocationService {
  constructor() {
    this.lastAddress = null;
    this.addressCache = new Map();
    this.isOnline = navigator.onLine;
    
    // Listen for online/offline events
    window.addEventListener('online', () => {
      this.isOnline = true;
    });
    
    window.addEventListener('offline', () => {
      this.isOnline = false;
    });
  }

  /**
   * Get address from coordinates using reverse geocoding
   * @param {number} lat - Latitude
   * @param {number} lng - Longitude
   * @returns {Promise<Object>} Address information
   */
  async getAddressFromCoordinates(lat, lng) {
    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    
    // Check cache first
    if (this.addressCache.has(cacheKey)) {
      return this.addressCache.get(cacheKey);
    }

    // If offline, return cached or basic info
    if (!this.isOnline) {
      const offlineInfo = {
        address: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
        city: 'Offline mode',
        country: 'Location services unavailable',
        isOffline: true
      };
      this.addressCache.set(cacheKey, offlineInfo);
      this.lastAddress = offlineInfo;
      return offlineInfo;
    }

    try {
      // Using OpenStreetMap Nominatim API (free, no API key required)
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        {
          headers: {
            'User-Agent': 'GPS-Speedometer-App'
          },
          timeout: 5000 // 5 second timeout
        }
      );

      if (!response.ok) {
        throw new Error('Geocoding service unavailable');
      }

      const data = await response.json();
      
      const addressInfo = {
        address: data.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
        city: data.address?.city || data.address?.town || data.address?.village || 'Unknown city',
        state: data.address?.state || data.address?.region || '',
        country: data.address?.country || 'Unknown country',
        postcode: data.address?.postcode || '',
        road: data.address?.road || 'Unknown road',
        isOffline: false,
        raw: data
      };

      // Cache the result
      this.addressCache.set(cacheKey, addressInfo);
      this.lastAddress = addressInfo;
      
      return addressInfo;
    } catch (error) {
      console.warn('Reverse geocoding failed:', error);
      
      // Return basic location info with coordinates
      const fallbackInfo = {
        address: `Coordinates: ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
        city: 'Address lookup failed',
        country: 'Check internet connection',
        road: 'GPS coordinates available',
        isOffline: false,
        error: error.message
      };
      
      this.addressCache.set(cacheKey, fallbackInfo);
      this.lastAddress = fallbackInfo;
      return fallbackInfo;
    }
  }

  /**
   * Generate shareable location link
   * @param {number} lat - Latitude
   * @param {number} lng - Longitude
   * @returns {Object} Shareable links
   */
  generateLocationLinks(lat, lng) {
    return {
      googleMaps: `https://www.google.com/maps?q=${lat},${lng}`,
      appleMaps: `https://maps.apple.com/?q=${lat},${lng}`,
      openStreetMap: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}&zoom=15`,
      coordinates: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      plusCode: this.generatePlusCode(lat, lng)
    };
  }

  /**
   * Generate Plus Code (simplified version)
   * @param {number} lat - Latitude
   * @param {number} lng - Longitude
   * @returns {string} Plus code
   */
  generatePlusCode(lat, lng) {
    // This is a simplified plus code generation
    // In production, you'd use the official Google Plus Codes library
    const latCode = Math.floor((lat + 90) * 8000).toString(32).toUpperCase();
    const lngCode = Math.floor((lng + 180) * 8000).toString(32).toUpperCase();
    return `${latCode.slice(-4)}+${lngCode.slice(-4)}`;
  }

  /**
   * Share location using Web Share API or fallback
   * @param {number} lat - Latitude
   * @param {number} lng - Longitude
   * @param {string} address - Address string
   */
  async shareLocation(lat, lng, address = '') {
    const locationText = address || `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    const shareData = {
      title: 'My Current Location',
      text: `I'm currently at: ${locationText}`,
      url: `https://www.google.com/maps?q=${lat},${lng}`
    };

    try {
      if (navigator.share && navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return { success: true, method: 'native' };
      } else {
        // Fallback: copy to clipboard
        const textToShare = `${shareData.text}\n${shareData.url}`;
        await navigator.clipboard.writeText(textToShare);
        return { success: true, method: 'clipboard' };
      }
    } catch (error) {
      console.warn('Share failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get current location info
   * @returns {Object|null} Last known address info
   */
  getLastKnownAddress() {
    return this.lastAddress;
  }

  /**
   * Clear address cache
   */
  clearCache() {
    this.addressCache.clear();
    this.lastAddress = null;
  }

  /**
   * Calculate bearing between two points
   * @param {number} lat1 - Start latitude
   * @param {number} lng1 - Start longitude
   * @param {number} lat2 - End latitude
   * @param {number} lng2 - End longitude
   * @returns {number} Bearing in degrees
   */
  calculateBearing(lat1, lng1, lat2, lng2) {
    const dLng = this.toRadians(lng2 - lng1);
    const lat1Rad = this.toRadians(lat1);
    const lat2Rad = this.toRadians(lat2);
    
    const y = Math.sin(dLng) * Math.cos(lat2Rad);
    const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - 
              Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLng);
    
    const bearing = Math.atan2(y, x);
    return (this.toDegrees(bearing) + 360) % 360;
  }

  /**
   * Convert radians to degrees
   * @param {number} radians - Angle in radians
   * @returns {number} Angle in degrees
   */
  toDegrees(radians) {
    return radians * (180 / Math.PI);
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
   * Format bearing as compass direction
   * @param {number} bearing - Bearing in degrees
   * @returns {string} Compass direction
   */
  formatBearing(bearing) {
    const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 
                       'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const index = Math.round(bearing / 22.5) % 16;
    return directions[index];
  }
}

export default LocationService;