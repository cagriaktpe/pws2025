import { Component, OnInit, OnDestroy, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatTableModule } from '@angular/material/table';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatIconModule } from '@angular/material/icon';
import * as L from 'leaflet';
import { HttpClient } from '@angular/common/http';

interface Team {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
}

interface Distance {
  from_id: number;
  from_name: string;
  to_id: number;
  to_name: string;
  distance_km: string;
  duration_min: string;
}

interface DistancesResponse {
  teams: Team[];
  distances: Distance[];
}

@Component({
  selector: 'team-locations-page',
  templateUrl: './team-locations.html',
  styleUrls: ['./team-locations.scss'],
  imports: [CommonModule, MatTableModule, MatProgressSpinnerModule, MatIconModule],
  standalone: true
})
export class TeamLocationsPage implements OnInit, AfterViewInit, OnDestroy {
  private map?: L.Map;
  teams: Team[] = [];
  distances: Distance[] = [];
  loading = true;
  displayedColumns: string[] = ['from', 'to', 'distance', 'duration'];

  private readonly MAP_INIT_DELAY_MS = 100;
  private readonly MAP_RESIZE_DELAY_MS = 200;

  constructor(private http: HttpClient) {}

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
    setTimeout(() => {
      this.initMap();
      this.loadDistances();
    }, this.MAP_INIT_DELAY_MS);
  }

  ngOnDestroy() {
    if (this.map) {
      this.map.remove();
    }
  }

  private initMap() {
    // Default center (Istanbul, Turkey)
    const defaultLat = 41.0082;
    const defaultLng = 28.9784;

    this.map = L.map('locations-map', {
      dragging: true,
      touchZoom: true,
      doubleClickZoom: true,
      scrollWheelZoom: true,
      boxZoom: true,
      keyboard: true
    }).setView([defaultLat, defaultLng], 6);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(this.map);

    // Force map to recalculate its size
    setTimeout(() => {
      this.map?.invalidateSize();
    }, this.MAP_RESIZE_DELAY_MS);
  }

  private loadDistances() {
    this.loading = true;
    this.http.get<DistancesResponse>('/api/teams/distances').subscribe({
      next: (data) => {
        this.teams = data.teams;
        this.distances = data.distances;
        this.addMarkersToMap();
        this.fitMapBounds();
        this.loading = false;
      },
      error: (error) => {
        console.error('Error loading distances:', error);
        this.loading = false;
      }
    });
  }

  private addMarkersToMap() {
    if (!this.map || this.teams.length === 0) return;

    this.teams.forEach(team => {
      const marker = L.marker([team.latitude, team.longitude])
        .addTo(this.map!);
      
      // Create popup with text content to prevent XSS
      const popupDiv = document.createElement('div');
      popupDiv.textContent = team.name;
      marker.bindPopup(popupDiv);
    });
  }

  private fitMapBounds() {
    if (!this.map || this.teams.length === 0) return;

    const bounds = L.latLngBounds(
      this.teams.map(team => [team.latitude, team.longitude] as L.LatLngTuple)
    );
    
    this.map.fitBounds(bounds, { padding: [50, 50] });
  }
}
