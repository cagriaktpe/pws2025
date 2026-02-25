import { Router, Request, Response } from "express";

import { HttpError } from "../helpers/errors";
import { db, taskTableDef } from "../helpers/db";
import { Task } from "../model/task";
import { requireRole } from "../helpers/auth";

export const tasksRouter = Router();

// tasks endpoints
tasksRouter.get('/', requireRole([0, 1]), async (req: Request, res: Response) => {
  let query = `
    SELECT
      tasks.id, tasks.name, tasks.team_id, tasks.person_id, tasks.start_date, tasks.end_date,
      (
        SELECT json_object(
          'id', t.id,
          'name', t.name,
          'longname', t.longname,
          'color', t.color,
          'has_avatar', CASE WHEN t.has_avatar = 1 THEN true ELSE false END
        )
        FROM teams t
        WHERE t.id = tasks.team_id
      ) AS team_object,
      (
        SELECT json_object(
          'id', p.id,
          'firstname', p.firstname,
          'lastname', p.lastname,
          'email', p.email
        )
        FROM persons p
        WHERE p.id = tasks.person_id
      ) AS person_object
    FROM tasks
  `; // base query

  const sqlParams: any[] = [];

  // Handle team_id filter (comma-separated)
  const teamIds = req.query.team_id as string;
  if (teamIds) {
    const teamIdArray = teamIds.split(',').map(id => parseInt(id, 10)).filter(id => !isNaN(id) && id > 0);
    if (teamIdArray.length > 0) {
      query += ` WHERE tasks.team_id IN (${teamIdArray.map(() => '?').join(',')})`;
      sqlParams.push(...teamIdArray);
    }
  }

  const { total } = await db.connection!.get("SELECT COUNT(1) AS total FROM tasks");
  let filtered = total;
  
  const q = req.query.q as string;
  if (q) { // filter query provided
    // Build concat string for filtering - only use actual table columns
    let concat = Object.entries(taskTableDef.columns)
      .filter(([_name, def]) => !('skipFiltering' in def && def.skipFiltering))
      .map(([name, def]) => {
        if (def.type === 'DATE') {
          // special handling of date by conversion from unix timestamp in ms to YYYY-MM-DD
          return `COALESCE(strftime('%Y-%m-%d', ${taskTableDef.name}.${name} / 1000, 'unixepoch'),'')`;
        }
        return `COALESCE(${taskTableDef.name}.${name},'')`; // coalesce is needed to protect against potential null-values
      }).join(" || ' ' || ");
    
    // Add team and person data for filtering by joining tables
    concat += " || ' ' || COALESCE((SELECT t.name || ' ' || t.longname FROM teams t WHERE t.id = tasks.team_id),'')";
    concat += " || ' ' || COALESCE((SELECT p.firstname || ' ' || p.lastname || ' ' || p.email FROM persons p WHERE p.id = tasks.person_id),'')";
    
    const whereClause = teamIds ? ' AND ' : ' WHERE ';
    query += whereClause + '(' + concat + ') LIKE ?';
    sqlParams.push(`%${q.replace(/'/g, "''")}%`);
    
    // Build count query with same filtering logic
    const countQuery = teamIds 
      ? `SELECT COUNT(1) AS filtered FROM tasks WHERE tasks.team_id IN (${teamIds.split(',').map(() => '?').join(',')}) AND (${concat}) LIKE ?`
      : `SELECT COUNT(1) AS filtered FROM tasks WHERE (${concat}) LIKE ?`;
    const countParams = teamIds 
      ? [...teamIds.split(',').map(id => parseInt(id, 10)), `%${q.replace(/'/g, "''")}%`]
      : [`%${q.replace(/'/g, "''")}%`];
    const row = await db.connection!.get(countQuery, countParams);
    filtered = row.filtered;
  }
  
  const order = parseInt(req.query.order as string, 10);
  if (order > 0 && order <= Object.keys(taskTableDef.columns).length) { // order column provided; order cannot be parameterized
    query += ` ORDER BY ${order} ASC`; // we have to build this part of query directly
  } else if (order < 0 && -order <= Object.keys(taskTableDef.columns).length) {
    query += ` ORDER BY ${-order} DESC`;
  }
  
  const limit = parseInt(req.query.limit as string, 10);
  if (!isNaN(limit) && limit > 0) { // limit provided
    query += ' LIMIT ?';
    sqlParams.push(limit);
  }
  
  const offset = parseInt(req.query.offset as string, 10);
  if (!isNaN(limit) && limit > 0 && !isNaN(offset)) { // offset provided
    query += ' OFFSET ?';
    sqlParams.push(offset);
  }
  
  const tasks = (await db!.connection!.all(query, sqlParams))!.map(t => ({ 
    ...t, 
    team_object: t.team_object ? JSON.parse(t.team_object) : null,
    person_object: t.person_object ? JSON.parse(t.person_object) : null
  }));
  const response = { total, filtered, tasks };
  res.json(response);
});

tasksRouter.post('/', requireRole([0]), async (req: Request, res: Response) => {
  const { name, team_id, person_id, start_date, end_date } = req.body;
  await db!.connection!.exec('BEGIN IMMEDIATE'); // start transaction
  try {
    const newTask = new Task(name, team_id, person_id, new Date(start_date), end_date ? new Date(end_date) : null);
    
    // Verify person belongs to specified team
    const membership = await db!.connection!.get(
      'SELECT * FROM memberships WHERE person_id = ? AND team_id = ?',
      person_id, team_id
    );
    if (!membership) {
      throw new HttpError(400, 'Person must be a member of the assigned team');
    }
    
    const addedTask = await db!.connection!.get(
      'INSERT INTO tasks (name, team_id, person_id, start_date, end_date) VALUES (?, ?, ?, ?, ?) RETURNING *',
      newTask.name, newTask.team_id, newTask.person_id, newTask.start_date, newTask.end_date
    );
    await db!.connection!.exec('COMMIT');
    res.json(addedTask);
  } catch (error: Error | any) {
    await db!.connection!.exec('ROLLBACK');
    throw new HttpError(400, 'Cannot add task: ' + error.message); // bad request; validation or database error
  }
});

tasksRouter.put('/', requireRole([0]), async (req: Request, res: Response) => {
  const { id, name, team_id, person_id, start_date, end_date } = req.body;
  if (typeof id !== 'number' || id <= 0) {
    throw new HttpError(400, 'ID was not provided correctly');
  }
  await db!.connection!.exec('BEGIN IMMEDIATE'); // start transaction
  try {
    const taskToUpdate = new Task(name, team_id, person_id, new Date(start_date), end_date ? new Date(end_date) : null);
    taskToUpdate.id = id;  // retain the original id
    
    // Verify person belongs to specified team
    const membership = await db!.connection!.get(
      'SELECT * FROM memberships WHERE person_id = ? AND team_id = ?',
      person_id, team_id
    );
    if (!membership) {
      throw new HttpError(400, 'Person must be a member of the assigned team');
    }
    
    const updatedTask = await db.connection?.get(
      'UPDATE tasks SET name = ?, team_id = ?, person_id = ?, start_date = ?, end_date = ? WHERE id = ? RETURNING *',
      taskToUpdate.name, taskToUpdate.team_id, taskToUpdate.person_id, taskToUpdate.start_date, taskToUpdate.end_date, taskToUpdate.id
    );
    if (updatedTask) {
      await db!.connection!.exec('COMMIT');
      res.json(updatedTask); // return the updated task
    } else {
      await db!.connection!.exec('ROLLBACK');
      throw new HttpError(404, 'Task to update not found');
    }
  } catch (error: Error | any) {
    await db!.connection!.exec('ROLLBACK');
    throw new HttpError(400, 'Cannot update task: ' + error.message);  
  }
});

tasksRouter.delete('/', requireRole([0]), async (req: Request, res: Response) => {
  const id = parseInt(req.query.id as string, 10);
  if (isNaN(id) || id <= 0) {
    throw new HttpError(400, 'Cannot delete task');  
  }
  await db!.connection!.exec('BEGIN IMMEDIATE'); // start transaction
  try {
    const deletedTask = await db!.connection!.get('DELETE FROM tasks WHERE id = ? RETURNING *', id);
    if (deletedTask) {
      await db!.connection!.exec('COMMIT');
      res.json(deletedTask); // return the deleted task
    } else {
      await db!.connection!.exec('ROLLBACK'); 
      throw new HttpError(404, 'Task to delete not found');
    }
  } catch (error: Error | any) {
    await db!.connection!.exec('ROLLBACK');
    throw new HttpError(400, 'Cannot delete task: ' + error.message);  
  }
});
