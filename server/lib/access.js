// ======================================================
// DATA ACCESS RULES
// - Owners have full access to their investigations.
// - Administrators have read-only access to every investigation
//   (oversight and support), but cannot change other users' data.
// - Everyone else gets 404, so the existence of other users'
//   investigations is never revealed.
// ======================================================

export const isAdmin = user => user?.role === 'ADMIN';

// 'owner' | 'admin' | null
export function accessLevel(user, investigation) {
    if (!user || !investigation) return null;
    if (investigation.ownerId && investigation.ownerId === user.id) return 'owner';
    if (isAdmin(user)) return 'admin';
    return null;
}

// Prisma filter for the caller's own investigations.
export const ownedBy = user => ({ ownerId: user.id });

export class AccessError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

// Throws unless the user may read (or, with write, modify) it.
export function assertAccess(user, investigation, { write = false, notFound = 'Investigation not found' } = {}) {
    const level = accessLevel(user, investigation);

    if (!level) throw new AccessError(404, notFound, 'NOT_FOUND');

    if (write && level !== 'owner') {
        throw new AccessError(403, 'Administrators have read-only access to other users\' investigations.', 'READ_ONLY');
    }

    return level;
}

// Express error middleware for AccessError.
export function accessErrorHandler(error, req, res, next) {
    if (error instanceof AccessError) {
        return res.status(error.status).json({ success: false, error: error.message, code: error.code });
    }
    next(error);
}
