
/**
 * Barangays.js - Barangay management functionality
 * Handles barangay listings, filtering, searching, and map visualization
 */

// Global variables
let barangayMap;
let allMunicipalities = [];
let allBarangays = [];
let loadedMunicipalityBarangays = [];
let selectedMunicipalityId = null;
let selectedBarangayId = null;
// Keep a registry of markers by barangay id for quick focus
const markerByBarangayId = new Map();
// Keep a registry of boundary layers by barangay id
const boundaryByBarangayId = new Map();
// Keep a registry of heatmap layers
let heatmapLayer = null;
let populationHeatmapLayer = null;

/**
 * Set up search form functionality for filtering barangays
 */
function setupSearchForm(searchForm) {
    const searchInput = document.getElementById('search-barangay');
    if (!searchInput) return;
    searchInput.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase();
        filterBarangays(query);
    });
}

/**
 * Filter barangays based on search query
 */
function filterBarangays(query) {
    // Filter markers
    markerByBarangayId.forEach((marker, id) => {
        const barangay = allBarangays.find(b => String(b.id) === id);
        if (barangay && barangay.name.toLowerCase().includes(query)) {
            if (!barangayMap.hasLayer(marker)) barangayMap.addLayer(marker);
        } else {
            if (barangayMap.hasLayer(marker)) barangayMap.removeLayer(marker);
        }
    });

    // Filter boundaries
    boundaryByBarangayId.forEach((boundary, id) => {
        const barangay = allBarangays.find(b => String(b.id) === id);
        if (barangay && barangay.name.toLowerCase().includes(query)) {
            if (!barangayMap.hasLayer(boundary)) barangayMap.addLayer(boundary);
        } else {
            if (barangayMap.hasLayer(boundary)) barangayMap.removeLayer(boundary);
        }
    });
}

// Initialize barangays page
document.addEventListener('DOMContentLoaded', function() {
    // Initialize the barangays map if present
    const mapElement = document.getElementById('barangays-map');
    if (mapElement) {
        initializeBarangaysMap();
    }

    // Set up search form functionality
    const searchForm = document.getElementById('search-form');
    if (searchForm) {
        setupSearchForm(searchForm);
    }

    // Load all municipalities
    loadMunicipalities();

    // Set up municipality selector
    const municipalitySelect = document.getElementById('municipality-select');
    const barangaySelect = document.getElementById('barangay-select');

    if (municipalitySelect) {
        municipalitySelect.addEventListener('change', function() {
            selectedMunicipalityId = this.value || null;
            sessionStorage.setItem('barangays_page_muni_id', selectedMunicipalityId || '');
            selectedBarangayId = null;

            if (barangaySelect) {
                barangaySelect.innerHTML = '<option value="">-- All Barangays --</option>';
                barangaySelect.disabled = !selectedMunicipalityId;
            }

            if (selectedMunicipalityId) {
                loadAllBarangaysForMunicipality(selectedMunicipalityId).then(() => {
                    // Populate barangay dropdown
                    populateBarangayDropdown(allBarangays);
                });
            } else {
                // Reset barangay display when no municipality is selected
                document.getElementById('barangay-cards-container').innerHTML =
                    '<div class="col-12 text-center py-5"><p class="text-muted">Please select a municipality to view its barangays</p></div>';
                // Clear markers and boundaries
                clearBarangayMarkers();
                clearBarangayBoundaries();
            }
        });
    }

    if (barangaySelect) {
        barangaySelect.addEventListener('change', function() {
            selectedBarangayId = this.value || null;
            sessionStorage.setItem('barangays_page_brgy_id', selectedBarangayId || '');
            focusSelectedBarangayOnMap(selectedBarangayId);
        });
    }

    // Set up map controls
    setupMapControls();

    // Restore saved selections
    const savedMuni = sessionStorage.getItem('barangays_page_muni_id');
    const savedBrgy = sessionStorage.getItem('barangays_page_brgy_id');

    if (savedMuni && municipalitySelect) {
        municipalitySelect.value = savedMuni;
        selectedMunicipalityId = savedMuni;
        loadAllBarangaysForMunicipality(savedMuni).then(() => {
            populateBarangayDropdown(allBarangays);
            if (savedBrgy && barangaySelect) {
                barangaySelect.value = savedBrgy;
                selectedBarangayId = savedBrgy;
                focusSelectedBarangayOnMap(selectedBarangayId);
            }
        });
    }
});

/**

* Set up map control buttons and toggles

*/

function loadMunicipalities() {
    fetch('/api/municipalities/')
        .then(response => {
            if (!response.ok) {
                throw new Error(`Municipalities API error: ${response.status}`);
            }
            return response.json();
        })
        .then(data => {
            const municipalitySelect = document.getElementById('municipality-select');
            if (!municipalitySelect) {
                console.warn('municipality-select element not found');
                return;
            }

            const list = Array.isArray(data) ? data : (data.results || data.items || data.data || []);
            if (!list || list.length === 0) {
                console.warn('No municipalities available or unexpected response shape:', data);
                municipalitySelect.disabled = true;
                return;
            }

            allMunicipalities = list.map(m => ({
                id: m.id,
                name: m.name || m.municipality_name || 'Municipality',
                province: m.province || m.province_name || ''
            }));

            municipalitySelect.disabled = false;
            while (municipalitySelect.options.length > 1) {
                municipalitySelect.remove(1);
            }

            const sorted = [...allMunicipalities].sort((a,b)=>a.name.localeCompare(b.name));
            sorted.forEach(m => {
                if (m && m.id != null) {
                    const opt = document.createElement('option');
                    opt.value = m.id;
                    opt.textContent = m.province ? `${m.name}, ${m.province}` : `${m.name}`;
                    municipalitySelect.appendChild(opt);
                }
            });

            const urlParams = new URLSearchParams(window.location.search);
            const municipalityIdFromUrl = urlParams.get('municipality_id');
            if (municipalityIdFromUrl) {
                municipalitySelect.value = municipalityIdFromUrl;
                selectedMunicipalityId = municipalityIdFromUrl;
                loadAllBarangaysForMunicipality(municipalityIdFromUrl);
                return;
            }
            const savedMunicipalityId = sessionStorage.getItem('selectedMunicipalityId');
            if (savedMunicipalityId) {
                municipalitySelect.value = savedMunicipalityId;
                selectedMunicipalityId = savedMunicipalityId;
                loadAllBarangaysForMunicipality(savedMunicipalityId);
            }
        })
        .catch(err => {
            console.error('Error loading municipalities:', err);
            const municipalitySelect = document.getElementById('municipality-select');
            if (municipalitySelect) municipalitySelect.disabled = true;
        });
}

function setupMapControls() {
    // Add map control buttons dynamically
    const mapControls = document.createElement('div');
    mapControls.className = 'map-controls';
    mapControls.innerHTML = `
        <div class="card shadow-sm mb-2">
            <div class="card-body py-2">
                <h6 class="card-title mb-2">Map View</h6>
                <div class="form-check form-switch">
                    <input class="form-check-input" type="checkbox" id="toggle-satellite">
                    <label class="form-check-label" for="toggle-satellite">Satellite View</label>
                </div>
            </div>
        </div>
        <div class="card shadow-sm">
            <div class="card-body py-2">
                <h6 class="card-title mb-2">Tools</h6>
                <button class="btn btn-sm btn-outline-primary w-100 mb-1" id="fit-to-bounds">
                    <i class="fas fa-expand-arrows-alt me-1"></i> Fit to Area
                </button>
                <button class="btn btn-sm btn-outline-secondary w-100" id="reset-map">
                    <i class="fas fa-sync me-1"></i> Reset View
                </button>
            </div>
        </div>
    `;

    // Add controls to map container
    const mapContainer = document.getElementById('barangays-map');
    if (mapContainer) {
        mapContainer.style.position = 'relative';
        mapControls.style.position = 'absolute';
        mapControls.style.top = '10px';
        mapControls.style.right = '10px';
        mapControls.style.zIndex = '1000';
        mapControls.style.maxWidth = '200px';
        mapContainer.appendChild(mapControls);

        // Add event listeners for controls
        document.getElementById('toggle-satellite').addEventListener('change', function() {
            toggleSatelliteView(this.checked);
        });
        document.getElementById('fit-to-bounds').addEventListener('click', function() {
            fitMapToVisibleBarangays();
        });
        document.getElementById('reset-map').addEventListener('click', function() {
            resetMapView();
        });
    }
}

/**

* Initialize the barangays overview map

*/

function initializeBarangaysMap() {

// Create the map centered on the Philippines

barangayMap = L.map('barangays-map').setView([12.8797, 121.7740], 6);

// Add satellite layer as the default base layer
const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
}).addTo(barangayMap);

// Add street layer option
const streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
});

// Add layer control
const baseMaps = {
    "Street Map": streetLayer,
    "Satellite": satelliteLayer
};

L.control.layers(baseMaps).addTo(barangayMap);

// Load barangay data

loadBarangayMapData();

}

/**

* Load barangay data for map visualization

*/

function loadBarangayMapData() {
    fetch('/api/barangays/')
        .then(response => response.json())
        .then(data => {
            if (!data.results || data.results.length === 0) {
                console.warn('No barangay data available');
                return;
            }

            // Load active alerts to check affected barangays
            fetch('/api/flood-alerts/?active=true')
                .then(alertResponse => alertResponse.json())
                .then(alertData => {
                    const activeAlerts = alertData.results || [];
                    // Create a map of barangay IDs to their highest alert severity
                    const affectedBarangays = {};
                    activeAlerts.forEach(alert => {
                        (alert.affected_barangays || []).forEach(barangayId => {
                            // If this barangay doesn't have a severity yet or this alert has higher severity, update it
                            if (!affectedBarangays[barangayId] || alert.severity_level > affectedBarangays[barangayId]) {
                                affectedBarangays[barangayId] = alert.severity_level;
                            }
                        });
                    });

                    // Add barangay markers and boundaries to the map
                    addBarangayMarkers(data.results, affectedBarangays);
                    addBarangayBoundaries(data.results, affectedBarangays);
                })
                .catch(error => {
                    console.error('Error loading alert data:', error);
                    // Still add markers and boundaries without alert status
                    addBarangayMarkers(data.results, {});
                    addBarangayBoundaries(data.results, {});
                });
        })
        .catch(error => {
            console.error('Error loading barangay data:', error);
        });
}

/**

* Add barangay markers to the map

*/

function addBarangayMarkers(barangays, affectedBarangays) {
    // Reset marker registry
    markerByBarangayId.clear();

    // Collect all coordinates for bounding the map
    let coordinates = [];

    // Create markers for each barangay
    barangays.forEach(barangay => {
        if (!barangay.latitude || !barangay.longitude) return;

        // Add to coordinates list
        coordinates.push([barangay.latitude, barangay.longitude]);

        // Determine marker color based on alert severity
        let markerColor = '#198754'; // Default green (Normal)
        let severityText = 'Normal';
        const severity = affectedBarangays[barangay.id];
        if (severity) {
            switch (severity) {
                case 5:
                    markerColor = '#7F0000'; // Catastrophic
                    severityText = 'Catastrophic';
                    break;
                case 4:
                    markerColor = '#DC3545'; // Emergency
                    severityText = 'Emergency';
                    break;
                case 3:
                    markerColor = '#FD7E14'; // Warning
                    severityText = 'Warning';
                    break;
                case 2:
                    markerColor = '#FFC107'; // Watch
                    severityText = 'Watch';
                    break;
                case 1:
                    markerColor = '#0DCAF0'; // Advisory
                    severityText = 'Advisory';
                    break;
            }
        }

        // Create custom icon
        const icon = L.divIcon({
            className: 'custom-div-icon',
            html: `<div style="background-color: ${markerColor}; width: 15px; height: 15px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 8px rgba(0,0,0,0.3);"></div>`,
            iconSize: [15, 15],
            iconAnchor: [7.5, 7.5]
        });

        // Add marker with popup and store in registry
        const marker = L.marker([barangay.latitude, barangay.longitude], { icon: icon })
            .bindPopup(`
                <strong>${barangay.name}</strong><br>
                Population: ${barangay.population.toLocaleString()}<br>
                Status: <span style="color: ${markerColor};">${severityText}</span><br>
                <a href="/barangays/${barangay.id}/" class="btn btn-sm btn-primary mt-2">View Details</a>
            `)
            .addTo(barangayMap);

        markerByBarangayId.set(String(barangay.id), marker);
    });

    // If we have coordinates, adjust the map view
    if (coordinates.length > 0) {
        barangayMap.fitBounds(L.latLngBounds(coordinates), {
            padding: [50, 50],
            maxZoom: 10
        });
    }

    // If a specific barangay was selected previously, focus it
    if (selectedBarangayId) {
        focusSelectedBarangayOnMap(selectedBarangayId);
    }
}

/**

* Add barangay boundaries to the map

*/

function addBarangayBoundaries(barangays, affectedBarangays) {
    // Clear existing boundaries
    clearBarangayBoundaries();

    barangays.forEach(barangay => {
        // Check if barangay has boundary data (coordinates array)
        if (barangay.boundary_coordinates && barangay.boundary_coordinates.length > 0) {
            // Determine boundary color based on alert severity
            let boundaryColor = '#198754'; // Default green (Normal)
            let fillColor = '#198754';
            let fillOpacity = 0.1;
            let weight = 2;
            const severity = affectedBarangays[barangay.id];
            if (severity) {
                switch (severity) {
                    case 5:
                        boundaryColor = '#7F0000'; // Catastrophic
                        fillColor = '#7F0000';
                        fillOpacity = 0.3;
                        weight = 3;
                        break;
                    case 4:
                        boundaryColor = '#DC3545'; // Emergency
                        fillColor = '#DC3545';
                        fillOpacity = 0.25;
                        weight = 3;
                        break;
                    case 3:
                        boundaryColor = '#FD7E14'; // Warning
                        fillColor = '#FD7E14';
                        fillOpacity = 0.2;
                        weight = 2;
                        break;
                    case 2:
                        boundaryColor = '#FFC107'; // Watch
                        fillColor = '#FFC107';
                        fillOpacity = 0.15;
                        weight = 2;
                        break;
                    case 1:
                        boundaryColor = '#0DCAF0'; // Advisory
                        fillColor = '#0DCAF0';
                        fillOpacity = 0.1;
                        weight = 2;
                        break;
                }
            }

            // Create polygon for barangay boundary
            const boundary = L.polygon(barangay.boundary_coordinates, {
                color: boundaryColor,
                fillColor: fillColor,
                fillOpacity: fillOpacity,
                weight: weight,
                className: 'barangay-boundary'
            }).addTo(barangayMap);

            // Bind popup to boundary
            boundary.bindPopup(`
                <strong>${barangay.name}</strong><br>
                Area: ${barangay.area_sq_km ? barangay.area_sq_km + ' km²' : 'N/A'}<br>
                Population: ${barangay.population.toLocaleString()}<br>
                Population Density: ${barangay.population_density ? Math.round(barangay.population_density) + '/km²' : 'N/A'}<br>
                <a href="/barangays/${barangay.id}/" class="btn btn-sm btn-primary mt-2">View Details</a>
            `);

            // Store boundary in registry
            boundaryByBarangayId.set(String(barangay.id), boundary);
        } else if (barangay.latitude && barangay.longitude && barangay.area_sq_km) {
            // If no boundary coordinates but we have area, create a circular approximation
            const radius = Math.sqrt(barangay.area_sq_km * 1000000 / Math.PI); // Convert km² to m² and calculate radius
            let boundaryColor = '#198754';
            let fillColor = '#198754';
            let fillOpacity = 0.1;
            let weight = 2;
            const severity = affectedBarangays[barangay.id];
            if (severity) {
                switch (severity) {
                    case 5: boundaryColor = '#7F0000'; fillColor = '#7F0000'; fillOpacity = 0.3; weight = 3; break;
                    case 4: boundaryColor = '#DC3545'; fillColor = '#DC3545'; fillOpacity = 0.25; weight = 3; break;
                    case 3: boundaryColor = '#FD7E14'; fillColor = '#FD7E14'; fillOpacity = 0.2; weight = 2; break;
                    case 2: boundaryColor = '#FFC107'; fillColor = '#FFC107'; fillOpacity = 0.15; weight = 2; break;
                    case 1: boundaryColor = '#0DCAF0'; fillColor = '#0DCAF0'; fillOpacity = 0.1; weight = 2; break;
                }
            }

            const circle = L.circle([barangay.latitude, barangay.longitude], {
                radius: radius,
                color: boundaryColor,
                fillColor: fillColor,
                fillOpacity: fillOpacity,
                weight: weight,
                className: 'barangay-boundary'
            }).addTo(barangayMap);

            circle.bindPopup(`
                <strong>${barangay.name}</strong><br>
                Area: ${barangay.area_sq_km} km²<br>
                Population: ${barangay.population.toLocaleString()}<br>
                <em>Note: Boundary is approximated</em><br>
                <a href="/barangays/${barangay.id}/" class="btn btn-sm btn-primary mt-2">View Details</a>
            `);

            boundaryByBarangayId.set(String(barangay.id), circle);
        }
    });
}

/**

* Create population heatmap layer

*/

function createPopulationHeatmap(barangays) {
    if (populationHeatmapLayer) {
        barangayMap.removeLayer(populationHeatmapLayer);
    }

    // Prepare heatmap data
    const heatmapData = [];
    let maxPopulation = 0;
    barangays.forEach(barangay => {
        if (barangay.latitude && barangay.longitude && barangay.population) {
            maxPopulation = Math.max(maxPopulation, barangay.population);
            heatmapData.push([barangay.latitude, barangay.longitude, barangay.population]);
        }
    });

    // Normalize intensity based on maximum population
    const normalizedData = heatmapData.map(point => {
        return [point[0], point[1], point[2] / maxPopulation];
    });

    // Create heatmap layer
    populationHeatmapLayer = L.heatLayer(normalizedData, {
        radius: 25,
        blur: 15,
        maxZoom: 15,
        gradient: {
            0.4: 'blue',
            0.6: 'cyan',
            0.7: 'lime',
            0.8: 'yellow',
            1.0: 'red'
        }
    });

    return populationHeatmapLayer;
}

/**

* Create alert heatmap layer

*/

function createAlertHeatmap(barangays, affectedBarangays) {
    if (heatmapLayer) {
        barangayMap.removeLayer(heatmapLayer);
    }

    const heatmapData = [];
    barangays.forEach(barangay => {
        if (barangay.latitude && barangay.longitude) {
            const severity = affectedBarangays[barangay.id] || 0;
            // Convert severity to intensity (0-1)
            const intensity = severity / 5;
            if (intensity > 0) {
                heatmapData.push([barangay.latitude, barangay.longitude, intensity]);
            }
        }
    });

    if (heatmapData.length > 0) {
        heatmapLayer = L.heatLayer(heatmapData, {
            radius: 30,
            blur: 20,
            maxZoom: 15,
            gradient: {
                0.2: 'blue',
                0.4: 'cyan',
                0.6: 'lime',
                0.8: 'yellow',
                1.0: 'red'
            }
        });
    }

    return heatmapLayer;
}

/**

* Toggle barangay boundaries visibility

*/

function toggleBoundaries(show) {
    boundaryByBarangayId.forEach(boundary => {
        if (show) {
            barangayMap.addLayer(boundary);
        } else {
            barangayMap.removeLayer(boundary);
        }
    });
}

/**
 * Toggle barangay markers visibility
 */
function toggleMarkers(show) {
    markerByBarangayId.forEach(marker => {
        if (show) {
            barangayMap.addLayer(marker);
        } else {
            barangayMap.removeLayer(marker);
        }
    });
}

/**
 * Toggle population heatmap
 */
function togglePopulationHeatmap(show) {
    if (show) {
        if (!populationHeatmapLayer) {
            createPopulationHeatmap(allBarangays);
        }
        if (populationHeatmapLayer) {
            barangayMap.addLayer(populationHeatmapLayer);
        }
    } else {
        if (populationHeatmapLayer) {
            barangayMap.removeLayer(populationHeatmapLayer);
        }
    }
}

/**
 * Toggle alert heatmap
 */
function toggleAlertHeatmap(show) {
    if (show) {
        if (!heatmapLayer) {
            // Need to get affected barangays data first
            fetch('/api/flood-alerts/?active=true')
                .then(response => response.json())
                .then(alertData => {
                    const activeAlerts = alertData.results || [];
                    const affectedBarangays = {};
                    activeAlerts.forEach(alert => {
                        (alert.affected_barangays || []).forEach(barangayId => {
                            if (!affectedBarangays[barangayId] || alert.severity_level > affectedBarangays[barangayId]) {
                                affectedBarangays[barangayId] = alert.severity_level;
                            }
                        });
                    });
                    createAlertHeatmap(allBarangays, affectedBarangays);
                    if (heatmapLayer) {
                        barangayMap.addLayer(heatmapLayer);
                    }
                });
        } else {
            barangayMap.addLayer(heatmapLayer);
        }
    } else {
        if (heatmapLayer) {
            barangayMap.removeLayer(heatmapLayer);
        }
    }
}

/**
 * Toggle satellite view
 */
function toggleSatelliteView(show) {
    if (show) {
        // Switch to satellite layer
        barangayMap.eachLayer(function(layer) {
            if (layer instanceof L.TileLayer && layer._url.includes('openstreetmap.org')) {
                barangayMap.removeLayer(layer);
            }
        });
        const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
        });
        barangayMap.addLayer(satelliteLayer);
    } else {
        // Switch back to street map
        barangayMap.eachLayer(function(layer) {
            if (layer instanceof L.TileLayer && layer._url.includes('arcgisonline.com')) {
                barangayMap.removeLayer(layer);
            }
        });
        const streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        });
        barangayMap.addLayer(streetLayer);
    }
}

/**

* Fit map to show all visible barangays

*/

function fitMapToVisibleBarangays() {
    const bounds = L.latLngBounds();

    // Add all boundary bounds
    boundaryByBarangayId.forEach(boundary => {
        if (barangayMap.hasLayer(boundary)) {
            bounds.extend(boundary.getBounds());
        }
    });

    // If no boundaries visible, use markers
    if (bounds.isValid()) {
        barangayMap.fitBounds(bounds, { padding: [20, 20] });
    } else {
        const markerBounds = L.latLngBounds();
        markerByBarangayId.forEach(marker => {
            if (barangayMap.hasLayer(marker)) {
                markerBounds.extend(marker.getLatLng());
            }
        });
        if (markerBounds.isValid()) {
            barangayMap.fitBounds(markerBounds, { padding: [20, 20] });
        }
    }
}

/**
 * Reset map to default view
 */
function resetMapView() {
    barangayMap.setView([12.8797, 121.7740], 6);
}

/**

* Clear all barangay boundaries from map

*/

function clearBarangayBoundaries() {
    boundaryByBarangayId.forEach(boundary => {
        barangayMap.removeLayer(boundary);
    });
    boundaryByBarangayId.clear();
}

/**
 * Clear all barangay markers from map
 */
function clearBarangayMarkers() {
    // Remove markers only; preserve base tile layer
    const layersToRemove = [];
    barangayMap.eachLayer(layer => {
        if (layer instanceof L.Marker || layer instanceof L.Circle || layer instanceof L.CircleMarker) {
            layersToRemove.push(layer);
        }
    });
    layersToRemove.forEach(l => barangayMap.removeLayer(l));
    markerByBarangayId.clear();
}

/**

* Focus on selected barangay with enhanced visualization

*/

function focusSelectedBarangayOnMap(barangayId) {
    if (!barangayId) return;

    const marker = markerByBarangayId.get(String(barangayId));
    const boundary = boundaryByBarangayId.get(String(barangayId));

    if (boundary && barangayMap) {
        // If boundary exists, fit map to show the boundary
        barangayMap.fitBounds(boundary.getBounds(), {
            padding: [50, 50],
            maxZoom: 15
        });

        // Highlight the boundary
        boundary.setStyle({
            weight: 4,
            fillOpacity: 0.3
        });

        // Reset highlight after delay
        setTimeout(() => {
            if (boundary.options) {
                boundary.setStyle({
                    weight: boundary.options.weight || 2,
                    fillOpacity: boundary.options.fillOpacity || 0.1
                });
            }
        }, 5000);

        // Open popup
        boundary.openPopup();
    } else if (marker && barangayMap) {
        // Fallback to marker if no boundary
        const latLng = marker.getLatLng();
        barangayMap.setView(latLng, 15, { animate: true });
        marker.openPopup();

        // Add a brief pulse effect
        const pulse = L.circleMarker(latLng, {
            radius: 28,
            color: '#0d6efd',
            fillColor: '#0d6efd',
            fillOpacity: 0.3,
            weight: 2
        }).addTo(barangayMap);

        setTimeout(() => barangayMap.removeLayer(pulse), 1800);
    } else {
        // If neither marker nor boundary present, try to find by data cache
        const found = allBarangays.find(b => String(b.id) === String(barangayId));
        if (found && found.latitude && found.longitude) {
            barangayMap.setView([found.latitude, found.longitude], 15, { animate: true });
        }
    }
}

/**
 * Populate the barangay dropdown with the provided barangays
 */
function populateBarangayDropdown(barangays) {
    const select = document.getElementById('barangay-select');
    if (!select) return;

    select.innerHTML = '<option value="">-- All Barangays --</option>';

    barangays.forEach(barangay => {
        const option = document.createElement('option');
        option.value = barangay.id;
        option.textContent = barangay.name;
        select.appendChild(option);
    });
}

// Render barangay cards in the container
function displayBarangayCards(municipality, barangays, alertsByBarangay = {}) {
    const container = document.getElementById('barangay-cards-container');
    if (!container) return;

    if (!Array.isArray(barangays) || barangays.length === 0) {
        container.innerHTML = `
            <div class="col-12 text-center py-5">
                <i class="fas fa-info-circle fa-2x text-muted mb-2"></i>
                <div class="text-muted">No barangays found for the selected municipality</div>
            </div>`;
        return;
    }

    const totalPopulation = barangays.reduce((sum, b) => sum + (b.population || 0), 0);

    // Sort by name then limit to 10 barangays
    const sortedBarangays = [...barangays].sort((a,b) => (a.name||'').localeCompare(b.name||''));
    const displayedBarangays = sortedBarangays.slice(0, 10);
    const displayedPopulation = displayedBarangays.reduce((sum, b) => sum + (b.population || 0), 0);

    let html = '';
    // Summary card
    html += `
        <div class="col-12 mb-3">
            <div class="alert alert-primary d-flex justify-content-between align-items-center" role="alert">
                <div>
                    <strong>${municipality && municipality.name ? municipality.name : 'Municipality'}</strong>
                    ${municipality && municipality.province ? `, ${municipality.province}` : ''}
                </div>
                <div>
                    <span class="me-3">Showing ${displayedBarangays.length} of ${barangays.length} Barangays</span>
                    <span>Displayed Population: <strong>${(displayedPopulation||0).toLocaleString()}</strong></span>
                </div>
            </div>
        </div>`;

    // Render cards for displayed barangays
    displayedBarangays.forEach(b => {
        const pop = b.population || 0;
        html += `
            <div class="col-md-4 col-lg-3 mb-3">
                <div class="card h-100 shadow-sm">
                    <div class="card-header bg-light py-2">
                        <div class="fw-semibold">${b.name || 'Barangay'}</div>
                    </div>
                    <div class="card-body">
                        <div class="d-flex justify-content-between mb-2">
                            <span>Population</span>
                            <strong>${pop.toLocaleString()}</strong>
                        </div>
                        ${b.contact_person ? `<div class="small text-muted">Contact: ${b.contact_person}</div>` : ''}
                        ${b.contact_number ? `<div class="small text-muted">Phone: ${b.contact_number}</div>` : ''}
                    </div>
                    <div class="card-footer bg-white d-flex justify-content-between">
                        <a class="btn btn-sm btn-outline-primary" href="/barangays/${b.id}/">
                            <i class="fas fa-eye me-1"></i> Details
                        </a>
                        ${b.latitude && b.longitude ? `<button class="btn btn-sm btn-outline-secondary" onclick="focusSelectedBarangayOnMap(${b.id}); document.getElementById('barangay-select') && (document.getElementById('barangay-select').value='${b.id}')">
                            <i class="fas fa-map-marker-alt me-1"></i> Show on Map
                        </button>` : ''}
                    </div>
                </div>
            </div>`;
    });

    container.innerHTML = html;
}

// Update map markers to reflect provided barangays
function updateMapWithBarangays(barangays) {
    if (!barangayMap) return;
    clearBarangayMarkers();

    const bounds = L.latLngBounds();
    barangays.forEach(b => {
        if (b.latitude && b.longitude) {
            const marker = L.marker([b.latitude, b.longitude])
                .bindPopup(`
                    <strong>${b.name}</strong><br/>
                    Population: ${(b.population||0).toLocaleString()}<br/>
                    <a class="btn btn-sm btn-primary mt-2" href="/barangays/${b.id}/">View Details</a>
                `)
                .addTo(barangayMap);
            markerByBarangayId.set(String(b.id), marker);
            bounds.extend([b.latitude, b.longitude]);
        }
    });

    if (bounds.isValid()) {
        barangayMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
    }
}

/**
 * Load all barangays for a specific municipality
 */
function loadAllBarangaysForMunicipality(municipalityId) {
    if (!municipalityId) return Promise.resolve();
    const muniId = parseInt(municipalityId);
    const cards = document.getElementById('barangay-cards-container');
    if (cards) {
        cards.innerHTML = `
            <div class="col-12 text-center py-5">
                <div class="spinner-border text-primary" role="status"><span class="visually-hidden">Loading...</span></div>
                <p class="mt-3 text-muted">Loading barangays for selected municipality...</p>
            </div>`;
    }
    // Attempt dedicated endpoint first; if not available, fall back to /api/barangays/
    const url = `/api/all-barangays/?municipality_id=${muniId}`;
    return fetch(url)
        .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
        .then(data => {
            // Prefer data.barangays; otherwise accept common shapes
            const list = data && Array.isArray(data.barangays) ? data.barangays
                       : (Array.isArray(data) ? data : (data.results || data.items || data.data || []));
            allBarangays = list || [];

            // Update dropdown and map/cards if helpers exist
            if (typeof populateBarangayDropdown === 'function') {
                populateBarangayDropdown(allBarangays);
            }
            if (typeof updateMapWithBarangays === 'function') {
                updateMapWithBarangays(allBarangays);
            }
            if (typeof displayBarangayCards === 'function') {
                // Build a minimal municipality object for header if not provided
                const municipality = data && (data.municipality || null) || { name: 'Municipality', province: '' };
                displayBarangayCards(municipality, allBarangays, {});
            }
        })
        .catch(() => {
            // Fallback to generic barangays endpoint filtered by municipality
            const fb = `/api/barangays/?municipality_id=${muniId}`;
            return fetch(fb)
                .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
                .then(data => {
                    const list = Array.isArray(data) ? data : (data.results || data.items || data.data || []);
                    allBarangays = list || [];
                    if (typeof populateBarangayDropdown === 'function') {
                        populateBarangayDropdown(allBarangays);
                    }
                    if (typeof updateMapWithBarangays === 'function') {
                        updateMapWithBarangays(allBarangays);
                    }
                    if (typeof displayBarangayCards === 'function') {
                        displayBarangayCards({ name: 'Municipality', province: '' }, allBarangays, {});
                    }
                })
                .catch(err => {
                    console.error('Error loading barangays for municipality:', err);
                    if (cards) {
                        cards.innerHTML = `
                            <div class="col-12 text-center py-5">
                                <i class="fas fa-exclamation-triangle fa-3x text-danger mb-3"></i>
                                <h5>Error loading barangays</h5>
                                <p class="text-muted">There was a problem loading barangay data. Please try again.</p>
                            </div>`;
                    }
                });
        });
}