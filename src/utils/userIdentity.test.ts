import test from 'node:test';
import assert from 'node:assert/strict';
import type { Task, TeamMember } from '../types/crm';
import {
  generateUniqueEmployeeCode,
  deduplicateTeamEmployeeCodes,
  isTaskAssignedToUserStrict,
  matchUserCredentialsStrict
} from './userIdentity';

const makeMember = (overrides: Partial<TeamMember>): TeamMember => ({
  id: 'user-test',
  name: 'Test User',
  role: 'Member',
  department: 'التسويق',
  avatar: '',
  status: 'online',
  email: 'test@swiftmynd.com',
  phone: '',
  username: 'test',
  password: '1234',
  employeeCode: 'SM-999',
  accessLevel: 'member',
  isAccountActive: true,
  joinedDate: '2026-01-01',
  ...overrides
});

test('deduplicateTeamEmployeeCodes fixes colliding SM-110 on abdullatif while keeping Amira on SM-110', () => {
  const amira = makeMember({
    id: 'user-amira',
    name: 'Amira',
    username: 'Amira2',
    role: 'account manager',
    employeeCode: 'SM-110'
  });
  const abdullatif = makeMember({
    id: 'user-1797259121122',
    name: 'abdullatif',
    username: 'abdullatif',
    role: 'SEO',
    employeeCode: 'SM-110' // stale colliding code from backup data
  });

  const fixed = deduplicateTeamEmployeeCodes([amira, abdullatif]);
  assert.equal(fixed[0].employeeCode, 'SM-110');
  assert.notEqual(fixed[1].employeeCode, 'SM-110');
  assert.match(fixed[1].employeeCode || '', /^SM-\d+$/);
});

test('generateUniqueEmployeeCode skips reserved codes SM-101..SM-111 and existing team codes', () => {
  const next = generateUniqueEmployeeCode([
    { employeeCode: 'SM-110' },
    { employeeCode: 'SM-112' }
  ]);
  assert.equal(next, 'SM-113');
});

test('isTaskAssignedToUserStrict isolates Abdullatif from Amira tasks even if employeeCode collided as SM-110', () => {
  const abdullatifWithStaleCode = makeMember({
    id: 'user-1797259121122',
    name: 'abdullatif',
    username: 'abdullatif',
    role: 'SEO',
    employeeCode: 'SM-110'
  });

  const amira = makeMember({
    id: 'user-amira',
    name: 'Amira',
    username: 'Amira2',
    role: 'account manager',
    employeeCode: 'SM-110'
  });

  const amiraTaskById = { id: 't1', title: 'Amira Task 1', assignedToId: 'user-amira' } as Task;
  const amiraTaskByName = { id: 't2', title: 'Amira Task 2', assignedToId: 'Amira2' } as Task;
  const amiraTaskByCode = { id: 't3', title: 'Amira Task 3', assignedToId: 'SM-110' } as Task;
  const abdullatifTask = { id: 't4', title: 'Abdullatif SEO Task', assignedToId: 'user-1797259121122' } as Task;
  const sharedTask = { id: 't5', title: 'Shared Team Task', assignedToId: 'all' } as Task;

  // Abdullatif MUST NOT see Amira's tasks
  assert.equal(isTaskAssignedToUserStrict(amiraTaskById, abdullatifWithStaleCode), false);
  assert.equal(isTaskAssignedToUserStrict(amiraTaskByName, abdullatifWithStaleCode), false);
  assert.equal(isTaskAssignedToUserStrict(amiraTaskByCode, abdullatifWithStaleCode), false);

  // Abdullatif sees his own tasks and 'all' tasks
  assert.equal(isTaskAssignedToUserStrict(abdullatifTask, abdullatifWithStaleCode), true);
  assert.equal(isTaskAssignedToUserStrict(sharedTask, abdullatifWithStaleCode), true);

  // Amira sees her own tasks and NOT Abdullatif's tasks
  assert.equal(isTaskAssignedToUserStrict(amiraTaskById, amira), true);
  assert.equal(isTaskAssignedToUserStrict(amiraTaskByName, amira), true);
  assert.equal(isTaskAssignedToUserStrict(amiraTaskByCode, amira), true);
  assert.equal(isTaskAssignedToUserStrict(abdullatifTask, amira), false);
});

test('matchUserCredentialsStrict prevents SM-110 login from matching abdullatif', () => {
  const abdullatif = makeMember({
    id: 'user-1797259121122',
    name: 'abdullatif',
    username: 'abdullatif',
    employeeCode: 'SM-110',
    password: 'abdullatif@Swift2026'
  });

  assert.equal(matchUserCredentialsStrict(abdullatif, 'SM-110', 'abdullatif@Swift2026'), false);
  assert.equal(matchUserCredentialsStrict(abdullatif, 'abdullatif', 'abdullatif@Swift2026'), true);
});
