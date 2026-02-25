import { Component, Input, Output, EventEmitter, OnInit, AfterViewInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as L from 'leaflet';

@Component({
  selector: 'location-map',
  templateUrl: './location-map.html',
  styleUrls: ['./location-map.scss'],
  imports: [CommonModule],
  standalone: true
})
export class LocationMapComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() latitude?: number;
  @Input() longitude?: number;
  @Output() locationChange = new EventEmitter<{ latitude: number | null; longitude: number | null }>();

  private map?: L.Map;
  private marker?: L.Marker;
  
  // Delays for proper map initialization and sizing
  private readonly MAP_INIT_DELAY_MS = 100; // Allow container to be fully rendered
  private readonly MAP_RESIZE_DELAY_MS = 200; // Allow Leaflet to recalculate dimensions

  ngOnInit() {
    // Fix for default marker icon issue with Leaflet in Angular
    const iconRetinaUrl = 'assets/marker-icon-2x.png';
    const iconUrl = 'assets/marker-icon.png';
    const shadowUrl = 'assets/marker-shadow.png';
    const iconDefault = L.icon({
      iconRetinaUrl,
      iconUrl,
      shadowUrl,
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      tooltipAnchor: [16, -28],
      shadowSize: [41, 41]
    });
    L.Marker.prototype.options.icon = iconDefault;
  }

  ngAfterViewInit() {
    // Add a small delay to ensure the container is properly sized
    setTimeout(() => {
      this.initMap();
    }, this.MAP_INIT_DELAY_MS);
  }

  ngOnDestroy() {
    if (this.map) {
      this.map.remove();
    }
  }

  private initMap() {
    // Default center (Istanbul, Turkey)
    const defaultLat = this.latitude ?? 41.0082;
    const defaultLng = this.longitude ?? 28.9784;

    this.map = L.map('map', {
      // Enable interactions
      dragging: true,
      touchZoom: true,
      doubleClickZoom: true,
      scrollWheelZoom: true,
      boxZoom: true,
      keyboard: true
    }).setView([defaultLat, defaultLng], 13);

    // Add click event IMMEDIATELY after map creation
    this.map.on('click', (e: L.LeafletMouseEvent) => {
      console.log('Map clicked at:', e.latlng);
      this.updateMarker(e.latlng);
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(this.map);

    // Force map to recalculate its size
    setTimeout(() => {
      this.map?.invalidateSize();
    }, this.MAP_RESIZE_DELAY_MS);

    // Add initial marker if coordinates are provided
    if (this.latitude !== undefined && this.longitude !== undefined) {
      this.marker = L.marker([this.latitude, this.longitude]).addTo(this.map);
    }

    // Set cursor to crosshair to indicate selection mode
    setTimeout(() => {
      const mapContainer = document.getElementById('map');
      if (mapContainer) {
        mapContainer.style.cursor = 'crosshair';
      }
    }, 100);
  }

  private updateMarker(latlng: L.LatLng) {
    if (!this.map) return;

    // Remove existing marker if any
    if (this.marker) {
      this.map.removeLayer(this.marker);
    }

    // Add new marker
    this.marker = L.marker(latlng).addTo(this.map);

    // Emit location change event
    this.locationChange.emit({
      latitude: latlng.lat,
      longitude: latlng.lng
    });
  }

  clearLocation() {
    if (!this.map) return;

    // Remove marker
    if (this.marker) {
      this.map.removeLayer(this.marker);
      this.marker = undefined;
    }

    // Emit null values to clear location
    this.locationChange.emit({
      latitude: null,
      longitude: null
    });
  }
}
