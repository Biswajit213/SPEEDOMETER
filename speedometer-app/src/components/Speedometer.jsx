import React, { useState, useEffect, useRef } from 'react';
import GPSService from '../services/gpsService';
import LocationService from '../services/locationService';
import './Speedometer.css';

const Speedometer = () => {
  const [speed, setSpeed] = useState(0);
  const [maxSpeed, setMaxSpeed] = useState(0);
  const [avgSpeed, setAvgSpeed] = useState(0);
  const [distance, setDistance] = useState(0);
  const [time, setTime] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [position, setPosition] = useState(null);
  const [battery, setBattery] = useState(100);
  const [signal, setSignal] = useState('4G');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [currentAddress, setCurrentAddress] = useState(null);
  const [showLocationPanel, setShowLocationPanel] = useState(false);
  const [heading, setHeading] = useState(0);
  const [locationShared, setLocationShared] = useState(false);
  const [gpsPermission, setGpsPermission] = useState('unknown'); // 'granted', 'denied', 'prompt', 'unknown'
  
  const gpsServiceRef = useRef(new GPSService());
  const locationServiceRef = useRef(new LocationService());
  const speedometerRef = useRef(null);
  const startTimeRef = useRef(null);
  const speedHistoryRef = useRef([]);
  const totalDistanceRef = useRef(0);
  const lastLocationUpdateRef = useRef(0);

  useEffect(() => {
    // Load saved data from localStorage
    const savedData = localStorage.getItem('speedometer-data');
    if (savedData) {
      try {
        const data = JSON.parse(savedData);
        setMaxSpeed(data.maxSpeed || 0);
        setDistance(data.totalDistance || 0);
        totalDistanceRef.current = data.totalDistance || 0;
        
        // Load last known location if available
        if (data.lastLocation && !isActive) {
          updateLocationAddress(data.lastLocation.lat, data.lastLocation.lng);
        }
      } catch (error) {
        console.log('Error loading saved data:', error);
      }
    }

    // Update time every second when active
    let timeInterval;
    if (isActive) {
      timeInterval = setInterval(() => {
        if (startTimeRef.current) {
          const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
          setTime(elapsed);
        }
      }, 1000);
    }

    // Get battery info if available
    if (navigator.getBattery) {
      navigator.getBattery().then(battery => {
        setBattery(Math.round(battery.level * 100));
        
        // Update battery level periodically
        battery.addEventListener('levelchange', () => {
          setBattery(Math.round(battery.level * 100));
        });
      });
    }

    // Handle online/offline status
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Handle PWA install prompt
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // Check GPS permission status
    checkGPSPermission();

    return () => {
      if (timeInterval) clearInterval(timeInterval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      gpsServiceRef.current.stopWatching();
    };
  }, [isActive]);

  const checkGPSPermission = async () => {
    try {
      if ('permissions' in navigator) {
        const permission = await navigator.permissions.query({ name: 'geolocation' });
        setGpsPermission(permission.state);
        
        permission.addEventListener('change', () => {
          setGpsPermission(permission.state);
        });
      } else if ('geolocation' in navigator) {
        setGpsPermission('available');
      } else {
        setGpsPermission('denied');
      }
    } catch (error) {
      console.log('Permission check failed:', error);
      setGpsPermission('unknown');
    }
  };

  const getLocationStatus = () => {
    if (!isActive) {
      return 'GPS OFF';
    }
    
    if (gpsPermission === 'denied') {
      return 'DENIED';
    }
    
    if (gpsPermission === 'prompt') {
      return 'ASKING';
    }
    
    if (position) {
      return 'ACTIVE';
    }
    
    return 'SEARCHING';
  };

  const getLocationStatusColor = () => {
    const status = getLocationStatus();
    switch (status) {
      case 'ACTIVE': return 'active';
      case 'SEARCHING': return 'searching';
      case 'ASKING': return 'asking';
      case 'DENIED': return 'inactive';
      case 'GPS OFF': return 'inactive';
      default: return '';
    }
  };

  const startTracking = async () => {
    try {
      setError(null);
      setIsActive(true);
      startTimeRef.current = Date.now();
      speedHistoryRef.current = [];
      totalDistanceRef.current = 0;
      setTime(0);
      setDistance(0);
      setAvgSpeed(0);

      // Check if geolocation is available
      if (!navigator.geolocation) {
        throw new Error('Geolocation is not supported by this browser');
      }

      console.log('Starting GPS tracking...');
      const success = gpsServiceRef.current.startWatching(
        (newSpeed, newPosition) => {
          console.log('GPS position received:', newPosition);
          const roundedSpeed = Math.round(newSpeed * 10) / 10;
          setSpeed(roundedSpeed);
          setPosition(newPosition);
          const accuracyInfo = gpsServiceRef.current.getAccuracyInfo();
          setAccuracy(accuracyInfo);
          
          // Update heading if available
          if (newPosition.coords.heading !== null) {
            setHeading(newPosition.coords.heading);
          }
          
          // Update max speed
          if (roundedSpeed > maxSpeed) {
            setMaxSpeed(roundedSpeed);
          }

          // Update average speed and distance
          speedHistoryRef.current.push(roundedSpeed);
          if (speedHistoryRef.current.length > 60) { // Keep last 60 readings
            speedHistoryRef.current.shift();
          }
          
          const avgSpd = speedHistoryRef.current.reduce((a, b) => a + b, 0) / speedHistoryRef.current.length;
          setAvgSpeed(Math.round(avgSpd * 10) / 10);

          // Calculate distance (simplified)
          if (speedHistoryRef.current.length > 1) {
            const speedMs = roundedSpeed / 3.6; // Convert to m/s
            totalDistanceRef.current += speedMs; // Add meters per second
            setDistance((totalDistanceRef.current / 1000).toFixed(2)); // Convert to km
          }

          // Update location address (throttled to every 10 seconds)
          const now = Date.now();
          if (now - lastLocationUpdateRef.current > 10000 || !currentAddress) {
            updateLocationAddress(newPosition.coords.latitude, newPosition.coords.longitude);
            lastLocationUpdateRef.current = now;
          }

          // Save data to localStorage
          const dataToSave = {
            maxSpeed: roundedSpeed > maxSpeed ? roundedSpeed : maxSpeed,
            totalDistance: totalDistanceRef.current / 1000,
            lastUpdate: Date.now(),
            lastLocation: {
              lat: newPosition.coords.latitude,
              lng: newPosition.coords.longitude
            }
          };
          localStorage.setItem('speedometer-data', JSON.stringify(dataToSave));
        },
        (error) => {
          console.error('GPS error:', error);
          setError(error.message);
          setIsActive(false);
          setPosition(null);
        }
      );

      if (!success) {
        console.warn('GPS tracking failed to start');
        setIsActive(false);
        setError('Failed to start GPS tracking');
      } else {
        console.log('GPS tracking started successfully');
      }
    } catch (err) {
      setError(err.message);
      setIsActive(false);
    }
  };

  const stopTracking = () => {
    console.log('Stopping GPS tracking...');
    gpsServiceRef.current.stopWatching();
    setIsActive(false);
    setSpeed(0);
    setPosition(null);
    setAccuracy(null);
    startTimeRef.current = null;
  };

  const resetData = () => {
    setMaxSpeed(0);
    setAvgSpeed(0);
    setDistance(0);
    setTime(0);
    speedHistoryRef.current = [];
    totalDistanceRef.current = 0;
    
    // Clear localStorage
    localStorage.removeItem('speedometer-data');
    
    if (isActive) {
      startTimeRef.current = Date.now();
    }
  };

  const installPWA = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const result = await installPrompt.userChoice;
      if (result.outcome === 'accepted') {
        setInstallPrompt(null);
      }
    }
  };

  const updateLocationAddress = async (lat, lng) => {
    try {
      // Set a temporary loading state if no address exists yet
      if (!currentAddress) {
        setCurrentAddress({
          address: 'Loading address...',
          city: 'Please wait',
          country: 'Fetching location info',
          isOffline: false,
          loading: true
        });
      }
      
      const addressInfo = await locationServiceRef.current.getAddressFromCoordinates(lat, lng);
      setCurrentAddress(addressInfo);
    } catch (error) {
      console.warn('Failed to get address:', error);
      // Set fallback address with coordinates
      setCurrentAddress({
        address: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
        city: 'Address unavailable',
        country: 'GPS coordinates only',
        isOffline: false,
        error: true
      });
    }
  };

  const shareCurrentLocation = async () => {
    if (!position) {
      setError('No location available to share');
      return;
    }

    try {
      const result = await locationServiceRef.current.shareLocation(
        position.coords.latitude,
        position.coords.longitude,
        currentAddress?.address
      );
      
      if (result.success) {
        setLocationShared(true);
        setTimeout(() => setLocationShared(false), 3000);
        
        if (result.method === 'clipboard') {
          // Show a temporary message that location was copied
          setError('Location copied to clipboard!');
          setTimeout(() => setError(null), 2000);
        }
      } else {
        setError('Failed to share location');
      }
    } catch (error) {
      setError('Location sharing not supported');
    }
  };

  const openInMaps = (service = 'google') => {
    if (!position) return;
    
    const links = locationServiceRef.current.generateLocationLinks(
      position.coords.latitude,
      position.coords.longitude
    );
    
    let url;
    switch (service) {
      case 'apple':
        url = links.appleMaps;
        break;
      case 'osm':
        url = links.openStreetMap;
        break;
      default:
        url = links.googleMaps;
    }
    
    window.open(url, '_blank');
  };

  const toggleLocationPanel = () => {
    setShowLocationPanel(!showLocationPanel);
    
    // If opening panel and we have position but no address, try to get it
    if (!showLocationPanel && position && !currentAddress) {
      updateLocationAddress(position.coords.latitude, position.coords.longitude);
    }
  };

  const refreshLocation = () => {
    if (position) {
      // Reset the throttle timer to force immediate update
      lastLocationUpdateRef.current = 0;
      updateLocationAddress(position.coords.latitude, position.coords.longitude);
    }
  };

  const formatSpeed = (speedValue) => {
    return speedValue.toFixed(1);
  };

  const formatTime = (seconds) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const getSpeedColor = (speedValue) => {
    if (speedValue < 20) return '#00ff00'; // Green
    if (speedValue < 50) return '#ffff00'; // Yellow
    if (speedValue < 80) return '#ff8800'; // Orange
    return '#ff0000'; // Red
  };

  const calculateNeedleAngle = (speedValue) => {
    // Convert speed to angle (0-270 degrees for 0-240 km/h)
    const maxDisplaySpeed = 240;
    const maxAngle = 270;
    const angle = Math.min((speedValue / maxDisplaySpeed) * maxAngle, maxAngle);
    return angle - 135; // Offset to start from bottom-left
  };

  return (
    <div className="dashboard-container">
      {/* Status Bar */}
      <div className="status-bar">
        <div className="time-display">{formatTime(time)}</div>
        <div className="status-icons">
          <span className={`connection-icon ${isOnline ? 'online' : 'offline'}`}>
            {isOnline ? '🌐' : '📴'}
          </span>
          <span className="signal-icon">{signal}</span>
          <span className="battery-icon">🔋{battery}%</span>
          <span className="gps-icon">📍GPS</span>
          {installPrompt && (
            <button className="install-btn" onClick={installPWA} title="Install App">
              📱
            </button>
          )}
        </div>
      </div>

      {error && <div className="error-message">{error}</div>}

      {/* Main Dashboard */}
      <div className="dashboard-content">
        {/* Left Panel - Stats */}
        <div className="left-panel">
          <div className="stat-card">
            <div className="stat-label">Max Speed</div>
            <div className="stat-value cyan">{formatSpeed(maxSpeed)}</div>
            <div className="stat-unit">KPH</div>
          </div>
          
          <div className="stat-card">
            <div className="stat-label">Distance</div>
            <div className="stat-value cyan">{distance}</div>
            <div className="stat-unit">km</div>
          </div>
          
          <div className="stat-card">
            <div className="stat-label">Avg Speed</div>
            <div className="stat-value cyan">{formatSpeed(avgSpeed)}</div>
            <div className="stat-unit">KPH</div>
          </div>
        </div>

        {/* Center - Main Speedometer */}
        <div className="center-panel">
          <div className="main-speedometer" ref={speedometerRef}>
            <div className="speedometer-ring">
              <div className="speed-marks">
                {[0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 240].map((mark, index) => (
                  <div
                    key={mark}
                    className="speed-mark"
                    style={{
                      transform: `rotate(${(index / 12) * 270 - 135}deg)`,
                    }}
                  >
                    <div className="mark-line" />
                    <span className="speed-number">{mark}</span>
                  </div>
                ))}
              </div>
              
              <div
                className="speed-needle"
                style={{
                  transform: `rotate(${calculateNeedleAngle(speed)}deg)`,
                }}
              />
              
              <div className="speedometer-center" />
            </div>
            
            <div className="current-speed-display">
              <div className="current-speed" style={{ color: getSpeedColor(speed) }}>
                {Math.round(speed)}
              </div>
              <div className="speed-label">Current Speed</div>
              <div className="speed-unit">KPH</div>
            </div>
          </div>
        </div>

        {/* Right Panel - Additional Info */}
        <div className="right-panel">
          <div className="info-card">
            <div className="info-label">Time</div>
            <div className="info-value">{formatTime(time)}</div>
          </div>
          
          {accuracy && (
            <div className="info-card">
              <div className="info-label">Accuracy</div>
              <div className="info-value">±{Math.round(accuracy.accuracy)}m</div>
            </div>
          )}
          
          <div className="info-card" onClick={toggleLocationPanel} style={{cursor: 'pointer'}}>
            <div className="info-label">Location 📍</div>
            <div className={`info-value ${showLocationPanel ? 'active' : ''} ${getLocationStatusColor()}`}>
              {getLocationStatus()}
            </div>
          </div>
          
          <div className="info-card">
            <div className="info-label">Status</div>
            <div className={`info-value ${isActive ? 'active' : 'inactive'}`}>
              {isActive ? 'TRACKING' : 'STOPPED'}
            </div>
          </div>
        </div>
      </div>

      {/* Location Panel */}
      {showLocationPanel && (
        <div className="location-panel">
          <div className="location-header">
            <h3>📍 Current Location</h3>
            <div className="header-buttons">
              {position && (
                <button className="refresh-btn" onClick={refreshLocation} title="Refresh Address">
                  🔄
                </button>
              )}
              <button className="close-btn" onClick={toggleLocationPanel}>×</button>
            </div>
          </div>
          
          <div className="location-content">
            {position && (
              <>
                <div className="location-section">
                  <h4>Coordinates</h4>
                  <div className="coordinate-display">
                    <span className="coord-label">Latitude:</span>
                    <span className="coord-value">{position.coords.latitude.toFixed(6)}°</span>
                  </div>
                  <div className="coordinate-display">
                    <span className="coord-label">Longitude:</span>
                    <span className="coord-value">{position.coords.longitude.toFixed(6)}°</span>
                  </div>
                  {heading > 0 && (
                    <div className="coordinate-display">
                      <span className="coord-label">Heading:</span>
                      <span className="coord-value">{Math.round(heading)}° {locationServiceRef.current.formatBearing(heading)}</span>
                    </div>
                  )}
                </div>
                
                {currentAddress && (
                  <div className="location-section">
                    <h4>Address</h4>
                    <div className="address-display">
                      {currentAddress.loading ? (
                        <p className="loading-notice">🔄 Loading address information...</p>
                      ) : currentAddress.isOffline ? (
                        <p className="offline-notice">📴 Address lookup unavailable offline</p>
                      ) : currentAddress.error ? (
                        <>
                          <p className="error-notice">⚠️ Address lookup failed</p>
                          <p className="address-line">{currentAddress.address}</p>
                        </>
                      ) : (
                        <>
                          {currentAddress.road && <p className="address-line">📍 {currentAddress.road}</p>}
                          <p className="address-line">🏙️ {currentAddress.city}{currentAddress.state ? `, ${currentAddress.state}` : ''}</p>
                          <p className="address-line">🌍 {currentAddress.country} {currentAddress.postcode}</p>
                        </>
                      )}
                    </div>
                  </div>
                )}
                
                <div className="location-actions">
                  <h4>Actions</h4>
                  <div className="action-buttons">
                    <button className="action-btn share-btn" onClick={shareCurrentLocation}>
                      {locationShared ? '✓ Shared' : '📲 Share Location'}
                    </button>
                    <button className="action-btn maps-btn" onClick={() => openInMaps('google')}>
                      🗺️ Open in Google Maps
                    </button>
                    <button className="action-btn maps-btn" onClick={() => openInMaps('osm')}>
                      🌍 Open in OpenStreetMap
                    </button>
                  </div>
                </div>
                
                <div className="location-section">
                  <h4>Technical Info</h4>
                  <div className="tech-info">
                    <div className="tech-item">
                      <span>Accuracy:</span>
                      <span>±{Math.round(position.coords.accuracy)}m</span>
                    </div>
                    {position.coords.altitude && (
                      <div className="tech-item">
                        <span>Altitude:</span>
                        <span>{Math.round(position.coords.altitude)}m</span>
                      </div>
                    )}
                    <div className="tech-item">
                      <span>Provider:</span>
                      <span>{accuracy?.speedAccuracy || 'GPS'}</span>
                    </div>
                    <div className="tech-item">
                      <span>Last Update:</span>
                      <span>{new Date(position.timestamp).toLocaleTimeString()}</span>
                    </div>
                  </div>
                </div>
              </>
            )}
            
            {!position && (
              <div className="no-location">
                {gpsPermission === 'denied' ? (
                  <>
                    <p>📍 GPS Access Denied</p>
                    <p>Please enable location permissions in your browser settings</p>
                    <button className="action-btn" onClick={checkGPSPermission}>
                      🔄 Check Permissions Again
                    </button>
                  </>
                ) : gpsPermission === 'prompt' ? (
                  <>
                    <p>📍 Location Permission Required</p>
                    <p>Please allow location access when prompted</p>
                  </>
                ) : !isActive ? (
                  <>
                    <p>No location data available</p>
                    <p>Start GPS tracking to view location information</p>
                  </>
                ) : (
                  <>
                    <p>🔍 Searching for GPS signal...</p>
                    <p>Make sure you're outdoors or near a window</p>
                    <p className="searching-indicator">Looking for satellites...</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Controls */}
      <div className="bottom-controls">
        <div className="control-tabs">
          <button className="tab-button active">Analog</button>
          <button className="tab-button">Digital</button>
          <button className="tab-button">Map</button>
        </div>
        
        <div className="action-buttons">
          {!isActive ? (
            <button className="control-btn start-btn" onClick={startTracking}>
              START
            </button>
          ) : (
            <button className="control-btn stop-btn" onClick={stopTracking}>
              STOP
            </button>
          )}
          
          <button className="control-btn reset-btn" onClick={resetData}>
            RESET
          </button>
        </div>
      </div>
    </div>
  );
};

export default Speedometer;