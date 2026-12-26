import { ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from "../../../shared/domain/errors.js";
import {
  DEFAULT_SESSION_DURATION_MS,
  ROLES,
  sanitizeUser,
  validatePin,
  validateUsername
} from "../domain/domain.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";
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
  const token = dependencies.authCrypto.generateSessionToken();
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

function isValidLogin(user, authCrypto, pin) {
  if (!user || !user.is_active) {
    return false;
  }
  return authCrypto.verifyPin(pin, user.pin_salt, user.pin_hash);
}

function getClientKey(input, username) {
  if (input.clientKey) {
    return input.clientKey;
  }
  return username;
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
      if (rateLimiter) {
        rateLimiter.recordFailure(clientKey);
      }
      throw new UnauthorizedError("Invalid username or PIN");
    }

    if (rateLimiter) {
      rateLimiter.reset(clientKey);
    }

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
