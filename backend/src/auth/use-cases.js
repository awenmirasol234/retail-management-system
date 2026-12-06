import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from "../shared/errors.js";
import {
  DEFAULT_SESSION_DURATION_MS,
  ROLES,
  sanitizeUser,
  validateFullName,
  validatePin,
  validateRole,
  validateUsername
} from "./domain.js";
import { normalizeBoolean } from "../shared/validation.js";
import { runInUnitOfWork } from "../shared/ports.js";

function createSessionExpiry(nowIso) {
  const nowMilliseconds = Date.parse(nowIso);
  if (!Number.isFinite(nowMilliseconds)) {
    throw new ValidationError("System clock returned an invalid timestamp");
  }
  return new Date(nowMilliseconds + DEFAULT_SESSION_DURATION_MS).toISOString();
}

function requireInput(input) {
  if (!input) {
    throw new ValidationError("Input is required");
  }
}

function buildUserCredentials(authCrypto, pin) {
  const salt = authCrypto.generateSalt();
  return {
    pin_hash: authCrypto.hashPin(pin, salt),
    pin_salt: salt
  };
}

function buildNewUserRecord(dependencies, fields) {
  const credentials = buildUserCredentials(dependencies.authCrypto, fields.pin);
  const nowIso = dependencies.clock.nowIso();

  return {
    user_id: dependencies.idGenerator.nextId(),
    username: fields.username,
    full_name: fields.full_name,
    role: fields.role,
    pin_hash: credentials.pin_hash,
    pin_salt: credentials.pin_salt,
    is_active: 1,
    created_at: nowIso,
    updated_at: nowIso
  };
}

function createSessionRecord(dependencies, user, nowIso) {
  const token = dependencies.authCrypto.generateSessionToken();
  const expiresAt = createSessionExpiry(nowIso);

  return {
    session: {
      session_id: dependencies.idGenerator.nextId(),
      user_id: user.user_id,
      token: token,
      expires_at: expiresAt,
      created_at: nowIso
    },
    token: token,
    expires_at: expiresAt
  };
}

async function issueSession(dependencies, user, nowIso) {
  const sessionRecord = createSessionRecord(dependencies, user, nowIso);

  await dependencies.sessionRepository.createSession(sessionRecord.session);

  return {
    user: sanitizeUser(user),
    token: sessionRecord.token,
    expires_at: sessionRecord.expires_at
  };
}

function validateNewUserFields(input, roleRequired) {
  const fields = {
    username: validateUsername(input.username),
    full_name: validateFullName(input.full_name),
    pin: validatePin(input.pin)
  };
  if (roleRequired) {
    fields.role = validateRole(input.role);
  }
  return fields;
}

function isValidLogin(user, authCrypto, pin) {
  if (!user || !user.is_active) {
    return false;
  }
  return authCrypto.verifyPin(pin, user.pin_salt, user.pin_hash);
}

function recordLoginFailure(rateLimiter, clientKey) {
  if (rateLimiter) {
    rateLimiter.recordFailure(clientKey);
  }
}

function resetLoginFailures(rateLimiter, clientKey) {
  if (rateLimiter) {
    rateLimiter.reset(clientKey);
  }
}

function getClientKey(input, username) {
  if (input.clientKey) {
    return input.clientKey;
  }
  return username;
}

function validateUserId(userId) {
  if (!userId || typeof userId !== "string") {
    throw new ValidationError("User ID is required");
  }
}

function resolveUpdatedUserFields(user, input, dependencies) {
  let fullName = user.full_name;
  if (input.full_name !== undefined) {
    fullName = validateFullName(input.full_name);
  }

  let role = user.role;
  if (input.role !== undefined) {
    role = validateRole(input.role);
  }

  let isActive = user.is_active;
  if (input.is_active !== undefined) {
    isActive = normalizeBoolean(input.is_active, user.is_active, "is_active");
  }

  const credentials = resolveUpdatedCredentials(user, input, dependencies.authCrypto);
  return {
    full_name: fullName,
    role: role,
    pin_hash: credentials.pin_hash,
    pin_salt: credentials.pin_salt,
    is_active: isActive
  };
}

function resolveUpdatedCredentials(user, input, authCrypto) {
  if (input.pin === undefined || input.pin === "") {
    return {
      pin_hash: user.pin_hash,
      pin_salt: user.pin_salt
    };
  }

  const validPin = validatePin(input.pin);
  return buildUserCredentials(authCrypto, validPin);
}

async function ensureActiveOwnerRemains(user, updatedFields, userRepository) {
  const removingActiveOwner =
    user.role === ROLES.OWNER &&
    user.is_active &&
    (updatedFields.role !== ROLES.OWNER || !updatedFields.is_active);

  if (removingActiveOwner && userRepository.countActiveOwners) {
    const activeOwnerCount = await userRepository.countActiveOwners();
    if (activeOwnerCount <= 1) {
      throw new ConflictError("At least one active owner account is required");
    }
  }
}

async function revokeSessionsIfInactive(userId, isActive, sessionRepository) {
  if (!isActive) {
    await sessionRepository.deleteByUserId(userId);
  }
}

export function createGetAuthStatusUseCase(dependencies) {
  const userRepository = dependencies.userRepository;

  return async function getAuthStatus() {
    const count = await userRepository.countUsers();
    return {
      is_setup_required: count === 0,
      user_count: count
    };
  };
}

export function createSetupInitialOwnerUseCase(dependencies) {
  const userRepository = dependencies.userRepository;

  return async function setupInitialOwner(input) {
    const createOwner = async function createOwner() {
      requireInput(input);

      const count = await userRepository.countUsers();
      if (count > 0) {
        throw new ConflictError("Initial setup has already been completed");
      }

      const fields = validateNewUserFields(input, false);

      const user = buildNewUserRecord(dependencies, {
        username: fields.username,
        full_name: fields.full_name,
        role: ROLES.OWNER,
        pin: fields.pin
      });

      await userRepository.createUser(user);
      return issueSession(dependencies, user, user.created_at);
    };

    return runInUnitOfWork(dependencies.unitOfWork, createOwner);
  };
}

export function createLoginUseCase(dependencies) {
  const userRepository = dependencies.userRepository;
  const authCrypto = dependencies.authCrypto;
  const clock = dependencies.clock;
  const rateLimiter = dependencies.rateLimiter;

  return async function login(input) {
    requireInput(input);

    const validUsername = validateUsername(input.username);
    const validPin = validatePin(input.pin);

    const clientKey = getClientKey(input, validUsername);
    if (rateLimiter) {
      rateLimiter.check(clientKey);
    }

    const user = await userRepository.findByUsername(validUsername);
    if (!isValidLogin(user, authCrypto, validPin)) {
      recordLoginFailure(rateLimiter, clientKey);
      throw new UnauthorizedError("Invalid username or PIN");
    }

    resetLoginFailures(rateLimiter, clientKey);

    return issueSession(dependencies, user, clock.nowIso());
  };
}

export function createLogoutUseCase(dependencies) {
  const sessionRepository = dependencies.sessionRepository;

  return async function logout(input) {
    if (input && input.token) {
      await sessionRepository.deleteByToken(input.token);
    }
    return { success: true };
  };
}

export function createGetCurrentUserUseCase(dependencies) {
  const userRepository = dependencies.userRepository;
  const sessionRepository = dependencies.sessionRepository;
  const clock = dependencies.clock;

  return async function getCurrentUser(input) {
    if (!input || !input.token) {
      return null;
    }

    const session = await sessionRepository.findByToken(input.token);
    if (!session) {
      return null;
    }

    const nowIso = clock.nowIso();
    if (session.expires_at <= nowIso) {
      await sessionRepository.deleteByToken(input.token);
      return null;
    }

    const user = await userRepository.findById(session.user_id);
    if (!user || !user.is_active) {
      await sessionRepository.deleteByToken(input.token);
      return null;
    }

    return sanitizeUser(user);
  };
}

export function createCreateUserUseCase(dependencies) {
  const userRepository = dependencies.userRepository;

  return async function createUser(input) {
    requireInput(input);

    const fields = validateNewUserFields(input, true);

    const existing = await userRepository.findByUsername(fields.username);
    if (existing) {
      throw new ConflictError("Username already exists");
    }

    const user = buildNewUserRecord(dependencies, {
      username: fields.username,
      full_name: fields.full_name,
      role: fields.role,
      pin: fields.pin
    });

    await userRepository.createUser(user);
    return sanitizeUser(user);
  };
}

export function createUpdateUserUseCase(dependencies) {
  const userRepository = dependencies.userRepository;
  const sessionRepository = dependencies.sessionRepository;
  const clock = dependencies.clock;

  return async function updateUser(userId, input) {
    return runInUnitOfWork(dependencies.unitOfWork, async function updateUserInTransaction() {
      validateUserId(userId);
      requireInput(input);

      const user = await userRepository.findById(userId);
      if (!user) {
        throw new NotFoundError("User not found");
      }

      const updatedFields = resolveUpdatedUserFields(user, input, dependencies);
      await ensureActiveOwnerRemains(user, updatedFields, userRepository);
      await revokeSessionsIfInactive(userId, updatedFields.is_active, sessionRepository);

      const nowIso = clock.nowIso();
      const updated = await userRepository.updateUser(userId, {
        full_name: updatedFields.full_name,
        role: updatedFields.role,
        pin_hash: updatedFields.pin_hash,
        pin_salt: updatedFields.pin_salt,
        is_active: updatedFields.is_active,
        updated_at: nowIso
      });

      return sanitizeUser(updated);
    });
  };
}

export function createListUsersUseCase(dependencies) {
  const userRepository = dependencies.userRepository;

  return async function listUsers() {
    const users = await userRepository.listUsers();
    const results = [];
    for (let index = 0; index < users.length; index = index + 1) {
      results.push(sanitizeUser(users[index]));
    }
    return results;
  };
}

export function createChangePinUseCase(dependencies) {
  const userRepository = dependencies.userRepository;
  const authCrypto = dependencies.authCrypto;
  const clock = dependencies.clock;

  return async function changePin(input) {
    requireInput(input);

    const userId = input.user_id;
    validateUserId(userId);

    const currentPin = validatePin(input.current_pin);
    const newPin = validatePin(input.new_pin);

    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError("User not found");
    }

    if (!authCrypto.verifyPin(currentPin, user.pin_salt, user.pin_hash)) {
      throw new UnauthorizedError("Current PIN is incorrect");
    }

    const newSalt = authCrypto.generateSalt();
    const newHash = authCrypto.hashPin(newPin, newSalt);
    const nowIso = clock.nowIso();

    await userRepository.updateUser(userId, {
      full_name: user.full_name,
      role: user.role,
      pin_hash: newHash,
      pin_salt: newSalt,
      is_active: user.is_active,
      updated_at: nowIso
    });

    return { success: true };
  };
}
