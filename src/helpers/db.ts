// open sqlite database and create tables if they do not exist

import { open, Database } from "sqlite";
import sqlite3 from "sqlite3";
import { faker } from "@faker-js/faker";

import { Person } from "../model/person";
import { COLORS } from "../shared/colors";

export const db: { connection: Database | null} = {
  connection: null
};

export async function openDb(): Promise<void> {
  db.connection = await open({
    filename: process.env.DBFILE || './db/data.sqlite3',
    driver: sqlite3.Database
  });
  const { user_version } = await db.connection.get('PRAGMA user_version;') // get current db version
  
  if(!user_version) { // fresh database
    await db.connection!.exec('PRAGMA user_version = 2;');
    console.log('Reinitialize content...');
    await createSchemaAndData();
  } else if(user_version === 1) {
    // Migration from version 1 to version 2: add latitude and longitude columns
    console.log('Migrating database from version 1 to version 2...');
    await db.connection!.exec('ALTER TABLE teams ADD COLUMN latitude REAL;');
    await db.connection!.exec('ALTER TABLE teams ADD COLUMN longitude REAL;');
    await db.connection!.exec('PRAGMA user_version = 2;');
    console.log('Database migration completed.');
  }
  
  await db.connection.exec('PRAGMA foreign_keys = ON'); // to enforce FOREIGN KEY constraints checking
}

export const personTableDef = {
  name: 'persons',
  columns: {
    id: { type: 'INTEGER', primaryKey: true, autoincrement: true },
    firstname: { type: 'TEXT' },
    lastname: { type: 'TEXT' },
    birthdate: { type: 'DATE' },
    email: { type: 'TEXT' }
  }
};

export const teamTableDef = {
  name: 'teams',
  columns: {
    id: { type: 'INTEGER', primaryKey: true, autoincrement: true },
    name: { type: 'TEXT' },
    longname: { type: 'TEXT' },
    color: { type: 'TEXT', skipFiltering: true },
    has_avatar: { type: 'INTEGER', skipFiltering: true },
    latitude: { type: 'REAL', skipFiltering: true },
    longitude: { type: 'REAL', skipFiltering: true }
  }
};

export const membershipTableDef = {
  name: 'memberships',
  columns: {
    person_id: { type: 'INTEGER', notNull: true },
    team_id: { type: 'INTEGER', notNull: true }
  },
  primaryKey: ['person_id', 'team_id'], // to create composite primary key
  foreignKeys: [
    { column: 'person_id', references: 'persons(id)' },
    { column: 'team_id', references: 'teams(id)' }
  ]
};

export const taskTableDef = {
  name: 'tasks',
  columns: {
    id: { type: 'INTEGER', primaryKey: true, autoincrement: true },
    name: { type: 'TEXT', notNull: true },
    team_id: { type: 'INTEGER', notNull: true },
    person_id: { type: 'INTEGER', notNull: true },
    start_date: { type: 'DATE', notNull: true },
    end_date: { type: 'DATE' }
  },
  foreignKeys: [
    { column: 'team_id', references: 'teams(id)' },
    { column: 'person_id', references: 'persons(id)' }
  ]
};

function createTableStatement(def: { 
    name: string;
    columns: { [key: string]: { type: string; primaryKey?: boolean; autoincrement?: boolean; notNull?: boolean; unique?: boolean; default?: any; foreignKey?: any }},
    primaryKey?: string[];
    foreignKeys?: { column: string; references: string }[];
  }): string {
  // Create a create query by Def object
  const cols = Object.entries(def.columns).map(([name, opts]) => {
    let colDef = `${name} ${opts.type}`;
    if (opts.primaryKey) colDef += ' PRIMARY KEY';
    if (opts.autoincrement) colDef += ' AUTOINCREMENT';
    if (opts.notNull) colDef += ' NOT NULL';
    if (opts.unique) colDef += ' UNIQUE';
    if (opts.default !== undefined) colDef += ` DEFAULT ${opts.default}`;
    return colDef;
  });    
  if(def.primaryKey) {
    cols.push(`PRIMARY KEY (${def.primaryKey.join(', ')})`);
  }
  if(def.foreignKeys) {
    def.foreignKeys.forEach(fk => {
      cols.push(`FOREIGN KEY (${fk.column}) REFERENCES ${fk.references}`);
    });
  }
  return `CREATE TABLE IF NOT EXISTS ${def.name} (\n ${cols.join(',\n ')} \n);`;
}

// helper function to create shortcut from long name
function initials(name: string): string {
  return name.split(/[\s,&]+/).filter(word => /^[A-Z]/.test(word)).map(word => word[0]).join('');
}

export async function createSchemaAndData(): Promise<void> {
  const createPersonsStatement = createTableStatement(personTableDef);
  await db.connection!.run(createPersonsStatement);
  console.log('Persons table created');
  const personNum: number = parseInt(process.env.DBFAKEPERSONS || '1000');
  for(let i = 0; i < personNum; i++) {
    const options = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName()
    }
    const fakePerson = new Person(
      options.firstName,
      options.lastName,
      faker.date.birthdate({ min: 1950, max: 2007, mode: 'year' }),
      faker.internet.email(options).toLowerCase()
    );
    await db.connection!.run(
      'INSERT INTO persons (firstname, lastname, birthdate, email) VALUES (?, ?, ?, ?)',
      fakePerson.firstname, fakePerson.lastname, fakePerson.birthdate, fakePerson.email
    );
  }
  console.log(`${personNum} fake persons data created`);    

  const createTeamsStatement = createTableStatement(teamTableDef);
  await db.connection!.run(createTeamsStatement);
  console.log('Teams table created');
  const teamsNum: number = parseInt(process.env.DBFAKETEAMS || '10') || 10;
  for(let i = 0; i < teamsNum; i++) { 
    const name = faker.company.name();
    await db.connection!.run('INSERT INTO teams (name, longname, color, has_avatar, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?)',
      initials(name),
      name,
      COLORS[Math.floor(Math.random() * COLORS.length)],
      0,
      faker.location.latitude(),
      faker.location.longitude()
    );
  }
  console.log(`${teamsNum} fake teams data created`);

  const createMembershipsStatement = createTableStatement(membershipTableDef);
  await db.connection!.run(createMembershipsStatement);
  for(let membership of [
    [1,1], [1,2], [2,1], [2,3], [3,1], [3,2], [3,3], [3,4], [4,1], [5,1]
  ]) {
    await db.connection!.run('INSERT INTO memberships (person_id, team_id) VALUES (?, ?)', ...membership);
  }
  console.log('Memberships table created with sample data');

  const createTasksStatement = createTableStatement(taskTableDef);
  await db.connection!.run(createTasksStatement);
  console.log('Tasks table created');
  
  // Create sample tasks with realistic dates (past dates only)
  const now = new Date();
  const tasksData = [
    { name: 'Design System Architecture', person_id: 1, team_id: 1, start_date: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000), end_date: new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000) },
    { name: 'Implement Authentication', person_id: 2, team_id: 1, start_date: new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000), end_date: new Date(now.getTime() - 25 * 24 * 60 * 60 * 1000) },
    { name: 'Database Schema Design', person_id: 1, team_id: 2, start_date: new Date(now.getTime() - 50 * 24 * 60 * 60 * 1000), end_date: new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000) },
    { name: 'Frontend Development', person_id: 3, team_id: 1, start_date: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), end_date: null },
    { name: 'API Integration', person_id: 2, team_id: 3, start_date: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000), end_date: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000) },
    { name: 'Testing & QA', person_id: 3, team_id: 2, start_date: new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000), end_date: null },
    { name: 'Documentation', person_id: 3, team_id: 3, start_date: new Date(now.getTime() - 25 * 24 * 60 * 60 * 1000), end_date: new Date(now.getTime() - 18 * 24 * 60 * 60 * 1000) },
    { name: 'Performance Optimization', person_id: 3, team_id: 4, start_date: new Date(now.getTime() - 12 * 24 * 60 * 60 * 1000), end_date: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000) },
    { name: 'Security Audit', person_id: 4, team_id: 1, start_date: new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000), end_date: null },
    { name: 'User Training', person_id: 5, team_id: 1, start_date: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000), end_date: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000) }
  ];
  
  for (const task of tasksData) {
    await db.connection!.run(
      'INSERT INTO tasks (name, team_id, person_id, start_date, end_date) VALUES (?, ?, ?, ?, ?)',
      task.name, task.team_id, task.person_id, task.start_date, task.end_date
    );
  }
  console.log(`${tasksData.length} sample tasks created`);
}
