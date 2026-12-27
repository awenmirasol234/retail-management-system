import { ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from "../shared/errors.js";
import {
  DEFAULT_SESSION_DURATION_MS,
  ROLES,
  sanitizeUser,
  validatePin,
  validateUsername
} from "./domain.js";
import { runInUnitOfWork } from "../shared/ports.js";
import { generateSessionToken, verifyPin } from "./crypto.js";
import {
  buildNewUserRecord,
  requireInput,
  validateNewUserFields
} from "./user-helpers.js";

function createSessionExpiry(nowIso) {
  const nowMilliseconds = Date.parse(nowIso);
  if (!Number.isFinite(nowMilliseconds)) {
    throw new ValidationError("System clock returned an invalid timestamp");
  }
  return new Date(nowMilliseconds + DEFAULT_SESSION_DURATION_MS).toISOString();
}

async function issueSession(dependencies, user, nowIso) {
  const token = generateSessionToken();
  const expiresAt = createSessionExpiry(nowIso);
  const session = {
    session_id: dependencies.idGenerator.nextId(),
    user_id: user.user_id,
    token: token,
    expires_at: expiresAt,
    created_at: nowIso
  };

  await dependencies.sessionRepository.createSession(session);

  return {
    user: sanitizeUser(user),
    token: token,
    expires_at: expiresAt
  };
}

function isValidLogin(user, pin) {
  if (!user || !user.is_active) {
    return false;
  }
  return verifyPin(pin, user.pin_salt, user.pin_hash);
}

function getClientKey(input, username) {
  if (input.clientKey) {
    return input.clientKey;
  }
  return username;
}

export async function getAuthStatus(dependencies) {
  const count = await dependencies.userRepository.countUsers();
  return {
    is_setup_required: count === 0,
    user_count: count
  };
}

export async function setupInitialOwner(dependencies, input) {
  const userRepository = dependencies.userRepository;

  const createOwner = async function createOwner() {
    requireInput(input);

    const count = await userRepository.countUsers();
    if (count > 0) {
      throw new ConflictError("Initial setup has already been completed");
    }

    if (dependencies.setupToken) {
      if (input.setup_token !== dependencies.setupToken) {
        throw new ForbiddenError("Invalid setup token");
      }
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
}

export async function login(dependencies, input) {
  requireInput(input);

  const validUsername = validateUsername(input.username);
  const validPin = validatePin(input.pin);
  const rateLimiter = dependencies.rateLimiter;

  const clientKey = getClientKey(input, validUsername);
  if (rateLimiter) {
    rateLimiter.check(clientKey);
  }

  const user = await dependencies.userRepository.findByUsername(validUsername);
  if (!isValidLogin(user, validPin)) {
    if (rateLimiter) {
      rateLimiter.recordFailure(clientKey);
    }
    throw new UnauthorizedError("Invalid username or PIN");
  }

  if (rateLimiter) {
    rateLimiter.reset(clientKey);
  }

  return issueSession(dependencies, user, dependencies.clock.nowIso());
}

export async function logout(dependencies, input) {
  if (input && input.token) {
    await dependencies.sessionRepository.deleteByToken(input.token);
  }
  return { success: true };
}

export async function getCurrentUser(dependencies, input) {
  if (!input || !input.token) {
    return null;
  }

  const sessionRepository = dependencies.sessionRepository;
  const session = await sessionRepository.findByToken(input.token);
  if (!session) {
    return null;
  }

  const nowIso = dependencies.clock.nowIso();
  if (session.expires_at <= nowIso) {
    await sessionRepository.deleteByToken(input.token);
    return null;
  }

  const user = await dependencies.userRepository.findById(session.user_id);
  if (!user || !user.is_active) {
    await sessionRepository.deleteByToken(input.token);
    return null;
  }

  return sanitizeUser(user);
}
