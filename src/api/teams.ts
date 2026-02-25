import { Router, Request, Response } from "express";

import { HttpError } from "../helpers/errors";
import { db, teamTableDef } from "../helpers/db";
import { Team } from "../model/team";
import { deleteUploadedFile } from "../helpers/fileupload";
import { requireRole } from "../helpers/auth";
import { haversineDistance, estimateWalkingTime } from "../helpers/distance";

interface DistanceResult {
  from_id: number;
  from_name: string;
  to_id: number;
  to_name: string;
  distance_km: string;
  duration_min: string;
}

export const teamsRouter = Router();

// teams endpoints
teamsRouter.get('/', requireRole([0, 1]), async (req: Request, res: Response) => {
  let query = `
    SELECT
      id, name, longname, color, has_avatar, latitude, longitude,
      (
        SELECT COUNT(*)
        FROM memberships m
        WHERE m.team_id = teams.id
    ) AS member_count
    FROM teams
  ` // base query

  const sqlParams: any[] = [];

  const q = req.query.q as string;
  if (q) { // filter query provided
    let concat = Object.entries(teamTableDef.columns)
      .filter(([_name, def]) => !('skipFiltering' in def && def.skipFiltering))
      .map(([name, def]) => {
        if (def.type === 'DATE') {
          // special handling of date by conversion from unix timestamp in ms to YYYY-MM-DD
          return `COALESCE(strftime('%Y-%m-%d', ${teamTableDef.name}.${name} / 1000, 'unixepoch'),'')`;
        }
        return `COALESCE(${teamTableDef.name}.${name},'')`; // coalesce is needed to protect against potential null-values
      }).join(" || ' ' || ");
    query += ' WHERE ' + concat + ' LIKE ?';
    sqlParams.push(`%${q.replace(/'/g, "''")}%`);
  }
  const order = parseInt(req.query.order as string, 10);
  if (order > 0 && order <= Object.keys(teamTableDef.columns).length) { // order column provided; order cannot be parameterized
    query += ` ORDER BY ${order} ASC`; // we have to build this part of query directly
  } else if (order < 0 && -order <= Object.keys(teamTableDef.columns).length) {
    query += ` ORDER BY ${-order} DESC`;
  }
  const limit = parseInt(req.query.limit as string, 10);
  if (!isNaN(limit) && limit > 0) { // limit provided
    query += ' LIMIT ?';
    sqlParams.push(limit);
  }
  const offset = parseInt(req.query.offset as string, 0);
  if (!isNaN(offset)) { // offset provided
    query += ' OFFSET ?';
    sqlParams.push(offset);
  }
  const teams = await db!.connection!.all(query, sqlParams);
  res.json(teams);
});

teamsRouter.post('/', requireRole([0]), async (req: Request, res: Response) => {
  const { name, longname, color, has_avatar, latitude, longitude } = req.body; // assume body has correct shape so name is present
  try {
    const newTeam = new Team(name, longname, color, has_avatar, latitude, longitude);
    const addedTeam = await db!.connection!.get('INSERT INTO teams (name, longname, color, has_avatar, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?) RETURNING *',
      newTeam.name, newTeam.longname, newTeam.color, newTeam.has_avatar, newTeam.latitude, newTeam.longitude
    );
    res.json(addedTeam); // return the newly created Team; alternatively, you may consider returning the full list of teams
  } catch (error: Error | any) {
    throw new HttpError(400, 'Cannot add team: ' + error.message); // bad request; validation or database error
  }
});

teamsRouter.put('/', requireRole([0]), async (req: Request, res: Response) => {
  const { id, name, longname, color, has_avatar, latitude, longitude } = req.body;
  try {
    if (typeof id !== 'number' || id <= 0) {
      throw new HttpError(400, 'ID was not provided correctly');
    }
    const TeamToUpdate = new Team(name, longname, color, has_avatar, latitude, longitude);
    TeamToUpdate.id = id;  // retain the original id
    const updatedTeam = await db!.connection!.get('UPDATE teams SET name = ?, longname = ?, color = ?, has_avatar = ?, latitude = ?, longitude = ? WHERE id = ? RETURNING *',
      TeamToUpdate.name, TeamToUpdate.longname, TeamToUpdate.color, TeamToUpdate.has_avatar, TeamToUpdate.latitude, TeamToUpdate.longitude, TeamToUpdate.id
    );
    if (updatedTeam) {
      if(!has_avatar) {
        deleteUploadedFile(id.toString() + '.png', 'avatar'); // delete associated avatar file if exists
      }
      res.json(updatedTeam); // return the updated Team
    } else {
      throw new HttpError(404, 'Team to update not found');
    }
  } catch (error: Error | any) {
    throw new HttpError(400, 'Cannot update team: ' + error.message);
  }
});

teamsRouter.delete('/', requireRole([0]), async (req: Request, res: Response) => {
  const id = parseInt(req.query.id as string, 10);
  if (isNaN(id) || id <= 0) {
    throw new HttpError(404, 'ID was not provided correctly');
  }
  const deletedTeam = await db!.connection!.get('DELETE FROM teams WHERE id = ? RETURNING *', id);
  if (deletedTeam) {
    deleteUploadedFile(id.toString() + '.png', 'avatar'); // delete associated avatar file if exists
    res.json(deletedTeam); // return the deleted Team
  } else {
    throw new HttpError(404, 'Team to delete not found');
  }
});

// Calculate walking distances between all teams with locations using OSRM
teamsRouter.get('/distances', requireRole([0, 1]), async (req: Request, res: Response) => {
  try {
    // Get all teams with locations
    const teams = await db!.connection!.all(
      'SELECT id, name, latitude, longitude FROM teams WHERE latitude IS NOT NULL AND longitude IS NOT NULL'
    );

    if (teams.length === 0) {
      return res.json({ teams: [], distances: [] });
    }

    // Get OSRM API URL from environment (empty means use fallback)
    const osrmApiUrl = process.env.OSRM_API_URL || '';
    const useOsrm = osrmApiUrl.length > 0;

    // Build distance matrix with concurrent requests
    const distancePromises: Promise<DistanceResult | null>[] = [];
    
    for (let i = 0; i < teams.length; i++) {
      for (let j = i + 1; j < teams.length; j++) {
        const from = teams[i];
        const to = teams[j];
        
        // Create promise for each distance calculation
        const distancePromise = (async (): Promise<DistanceResult | null> => {
          try {
            let distance = 0;
            let duration = 0;

            if (useOsrm) {
              // Try OSRM API call for walking route
              const osrmUrl = `${osrmApiUrl}/route/v1/foot/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=false`;
              const response = await fetch(osrmUrl);
              const data = await response.json();
              
              if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
                const route = data.routes[0];
                distance = route.distance;
                duration = route.duration;
              } else {
                // OSRM request didn't return valid route, fall back to Haversine
                distance = haversineDistance(from.latitude, from.longitude, to.latitude, to.longitude);
                duration = estimateWalkingTime(distance);
              }
            } else {
              // Use Haversine distance calculation
              distance = haversineDistance(from.latitude, from.longitude, to.latitude, to.longitude);
              duration = estimateWalkingTime(distance);
            }

            return {
              from_id: from.id,
              from_name: from.name,
              to_id: to.id,
              to_name: to.name,
              distance_km: (distance / 1000).toFixed(2), // Convert meters to km
              duration_min: (duration / 60).toFixed(0) // Convert seconds to minutes
            };
          } catch (error) {
            console.error(`Error calculating distance between ${from.name} and ${to.name}:`, error);
            // Fall back to Haversine on error
            try {
              const distance = haversineDistance(from.latitude, from.longitude, to.latitude, to.longitude);
              const duration = estimateWalkingTime(distance);
              return {
                from_id: from.id,
                from_name: from.name,
                to_id: to.id,
                to_name: to.name,
                distance_km: (distance / 1000).toFixed(2),
                duration_min: (duration / 60).toFixed(0)
              };
            } catch (fallbackError) {
              console.error(`Fallback calculation also failed for ${from.name} and ${to.name}:`, fallbackError);
              return null;
            }
          }
        })();
        
        distancePromises.push(distancePromise);
      }
    }

    // Wait for all requests to complete and filter out nulls
    const results = await Promise.all(distancePromises);
    const distances = results.filter((d): d is DistanceResult => d !== null);

    res.json({ teams, distances });
  } catch (error: any) {
    throw new HttpError(500, 'Cannot calculate distances: ' + error.message);
  }
});
