import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { StaffRole, StaffStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  ADMINISTRATOR_PERMISSIONS,
  CONSOLE_PERMISSIONS,
  OPS_PERMISSIONS,
  PERMISSION_CATALOG,
  VIEWER_PERMISSIONS,
  permissionsForDbStaff,
} from '../../common/auth/permissions';
import { AuthUser } from '../../common/auth/current-user.decorator';
import { StaffAuthService, type StaffCognitoGroup } from '../../common/auth/staff-auth.service';
import { AuditService } from '../alerts/alerts.service';

const STAFF_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  cognitoSub: true,
  staffStatus: true,
  consoleRoleId: true,
  createdAt: true,
  updatedAt: true,
  consoleRole: {
    select: { id: true, name: true, isSystem: true, permissions: true },
  },
} as const;

@Injectable()
export class IamService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly staffAuth: StaffAuthService,
  ) {}

  async onModuleInit() {
    await this.ensureSystemRoles();
  }

  catalog() {
    return PERMISSION_CATALOG;
  }

  async ensureSystemRoles() {
    const administrator = await this.prisma.consoleRole.upsert({
      where: { name: 'Administrator' },
      create: {
        name: 'Administrator',
        description: 'Full console access except store ownership',
        isSystem: true,
        permissions: [...ADMINISTRATOR_PERMISSIONS],
      },
      update: { isSystem: true },
    });
    const ops = await this.prisma.consoleRole.upsert({
      where: { name: 'Ops' },
      create: {
        name: 'Ops',
        description: 'Fulfilment, support, and live ops',
        isSystem: true,
        permissions: [...OPS_PERMISSIONS],
      },
      update: { isSystem: true },
    });
    const viewer = await this.prisma.consoleRole.upsert({
      where: { name: 'Viewer' },
      create: {
        name: 'Viewer',
        description: 'Read-only operations',
        isSystem: true,
        permissions: [...VIEWER_PERMISSIONS],
      },
      update: { isSystem: true },
    });

    await this.prisma.user.updateMany({
      where: { role: StaffRole.ADMIN },
      data: { role: StaffRole.OPS, consoleRoleId: administrator.id },
    });
    await this.prisma.user.updateMany({
      where: { role: StaffRole.OPS, consoleRoleId: null },
      data: { consoleRoleId: ops.id },
    });
    await this.prisma.user.updateMany({
      where: { role: StaffRole.VIEWER, consoleRoleId: null },
      data: { consoleRoleId: viewer.id },
    });
  }

  async resolvePermissions(user: AuthUser): Promise<string[]> {
    if (user.permissions?.length) return user.permissions;
    const row = await this.findStaff(user);
    if (!row) return [];
    return permissionsForDbStaff(row.role, row.consoleRole?.permissions);
  }

  findStaff(user: AuthUser) {
    const or: { cognitoSub?: string; email?: string }[] = [];
    if (user.sub) or.push({ cognitoSub: user.sub });
    const email = user.email?.trim().toLowerCase();
    if (email) or.push({ email });
    if (!or.length) return null;
    return this.prisma.user.findFirst({
      where: { OR: or, role: { not: StaffRole.CUSTOMER } },
      select: STAFF_SELECT,
    });
  }

  /**
   * Link Cognito login to an existing console staff User (by sub or email).
   * Does not auto-create — invite the person in Console → Users first
   * (invite also creates the Cognito staff-pool user).
   */
  async syncStaffFromCognito(user: AuthUser) {
    if (user.role === StaffRole.CUSTOMER) return null;

    const email = user.email?.trim().toLowerCase() || null;

    if (user.sub) {
      const bySub = await this.prisma.user.findFirst({
        where: { cognitoSub: user.sub, role: { not: StaffRole.CUSTOMER } },
        select: STAFF_SELECT,
      });
      if (bySub) return bySub;
    }

    if (email) {
      const byEmail = await this.prisma.user.findUnique({
        where: { email },
        select: STAFF_SELECT,
      });
      if (byEmail && byEmail.role !== StaffRole.CUSTOMER) {
        return this.prisma.user.update({
          where: { id: byEmail.id },
          data: {
            cognitoSub: user.sub,
            name: byEmail.name ?? email.split('@')[0],
          },
          select: STAFF_SELECT,
        });
      }
    }

    return null;
  }

  /** Reject Cognito sessions whose email/sub is not an ACTIVE console staff user. */
  async assertActiveStaffFromIdToken(idToken: string) {
    const claims = this.decodeJwtPayload(idToken);
    const sub = typeof claims.sub === 'string' ? claims.sub : '';
    const email =
      typeof claims.email === 'string'
        ? claims.email.trim().toLowerCase()
        : null;
    if (!sub && !email) {
      throw new UnauthorizedException('Invalid staff token');
    }
    const staff = await this.findStaff({
      sub,
      email: email || undefined,
      role: StaffRole.VIEWER,
      groups: [],
    });
    if (!staff) {
      throw new ForbiddenException(
        'Not a registered console user. Add this email in Console → Users first.',
      );
    }
    if (staff.staffStatus === StaffStatus.SUSPENDED) {
      throw new ForbiddenException('Account suspended');
    }
    if (staff.staffStatus !== StaffStatus.ACTIVE) {
      throw new ForbiddenException('Staff account inactive');
    }
    return staff;
  }

  private decodeJwtPayload(token: string): Record<string, unknown> {
    const parts = token.split('.');
    if (parts.length < 2) throw new UnauthorizedException('Invalid token');
    try {
      const json = Buffer.from(parts[1], 'base64url').toString('utf8');
      return JSON.parse(json) as Record<string, unknown>;
    } catch {
      throw new UnauthorizedException('Invalid token');
    }
  }

  listRoles() {
    return this.prisma.consoleRole.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { users: true } } },
    });
  }

  async createRole(params: {
    name: string;
    description?: string;
    permissions: string[];
    actor: AuthUser;
  }) {
    const name = params.name.trim();
    if (!name) throw new BadRequestException('Name required');
    const permissions = this.sanitizePermissions(params.permissions);
    const role = await this.prisma.consoleRole.create({
      data: {
        name,
        description: params.description?.trim() || null,
        permissions,
      },
    });
    await this.audit.record({
      actorId: params.actor.sub,
      actorEmail: params.actor.email,
      action: 'role.create',
      entity: 'ConsoleRole',
      entityId: role.id,
      meta: { name, permissions },
    });
    return role;
  }

  async updateRole(params: {
    id: string;
    name?: string;
    description?: string;
    permissions?: string[];
    actor: AuthUser;
  }) {
    const existing = await this.prisma.consoleRole.findUnique({
      where: { id: params.id },
    });
    if (!existing) throw new NotFoundException('Role not found');
    const data: {
      name?: string;
      description?: string | null;
      permissions?: string[];
    } = {};
    if (params.name?.trim()) data.name = params.name.trim();
    if (params.description !== undefined) {
      data.description = params.description.trim() || null;
    }
    if (params.permissions) {
      data.permissions = this.sanitizePermissions(params.permissions);
    }
    const role = await this.prisma.consoleRole.update({
      where: { id: existing.id },
      data,
    });
    await this.audit.record({
      actorId: params.actor.sub,
      actorEmail: params.actor.email,
      action: 'role.update',
      entity: 'ConsoleRole',
      entityId: role.id,
      meta: data,
    });
    return role;
  }

  async deleteRole(id: string, actor: AuthUser) {
    const existing = await this.prisma.consoleRole.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!existing) throw new NotFoundException('Role not found');
    if (existing.isSystem) {
      throw new BadRequestException('Cannot delete a system role');
    }
    if (existing._count.users > 0) {
      throw new BadRequestException('Reassign users before deleting this role');
    }
    await this.prisma.consoleRole.delete({ where: { id } });
    await this.audit.record({
      actorId: actor.sub,
      actorEmail: actor.email,
      action: 'role.delete',
      entity: 'ConsoleRole',
      entityId: id,
      meta: { name: existing.name },
    });
    return { ok: true };
  }

  listUsers() {
    return this.prisma.user.findMany({
      where: { role: { not: StaffRole.CUSTOMER } },
      orderBy: { createdAt: 'asc' },
      select: STAFF_SELECT,
    });
  }

  async createStaff(params: {
    email: string;
    name?: string;
    consoleRoleId: string;
    actor: AuthUser;
  }) {
    const email = params.email.trim().toLowerCase();
    if (!email) throw new BadRequestException('Email required');
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new BadRequestException('Email already registered');
    }
    const cr = await this.prisma.consoleRole.findUnique({
      where: { id: params.consoleRoleId },
    });
    if (!cr) throw new NotFoundException('Console role not found');
    const staffRole =
      cr.name === 'Viewer' ? StaffRole.VIEWER : StaffRole.OPS;
    const name = params.name?.trim() || email.split('@')[0];
    const cognitoGroup: StaffCognitoGroup =
      cr.name === 'Viewer'
        ? 'VIEWER'
        : cr.name === 'Administrator'
          ? 'ADMIN'
          : 'OPS';

    let cognitoCreated = false;
    try {
      const invited = await this.staffAuth.inviteStaffUser(
        email,
        name,
        cognitoGroup,
      );
      cognitoCreated = invited.created;
      const user = await this.prisma.user.create({
        data: {
          email,
          name,
          role: staffRole,
          staffStatus: StaffStatus.ACTIVE,
          consoleRoleId: cr.id,
        },
        select: STAFF_SELECT,
      });
      await this.audit.record({
        actorId: params.actor.sub,
        actorEmail: params.actor.email,
        action: 'staff.create',
        entity: 'User',
        entityId: user.id,
        meta: {
          email,
          consoleRoleId: cr.id,
          consoleRole: cr.name,
          cognitoCreated,
        },
      });
      return { ...user, cognitoInvited: cognitoCreated };
    } catch (err) {
      if (cognitoCreated) {
        await this.staffAuth.deleteStaffUser(email).catch(() => undefined);
      }
      throw err;
    }
  }

  async updateMyName(actor: AuthUser, rawName: string) {
    const name = rawName.trim();
    if (name.length < 1) throw new BadRequestException('Name is required');
    if (name.length > 120) throw new BadRequestException('Name is too long');
    const staff = await this.findStaff(actor);
    if (!staff) {
      throw new NotFoundException('Staff profile not found');
    }
    return this.prisma.user.update({
      where: { id: staff.id },
      data: { name },
      select: STAFF_SELECT,
    });
  }

  async updateUser(params: {
    userId: string;
    actor: AuthUser;
    role?: StaffRole;
    consoleRoleId?: string | null;
    staffStatus?: StaffStatus;
  }) {
    const actorIsOwner = params.actor.role === StaffRole.OWNER;
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
    });
    if (!user || user.role === StaffRole.CUSTOMER) {
      throw new NotFoundException('Staff user not found');
    }
    if (user.role === StaffRole.OWNER && !actorIsOwner) {
      throw new ForbiddenException('Only an owner can change an owner');
    }
    if (params.role === StaffRole.CUSTOMER) {
      throw new BadRequestException('Cannot set staff to CUSTOMER here');
    }
    if (params.role === StaffRole.ADMIN) {
      throw new BadRequestException(
        'ADMIN is not assignable. Use the Administrator console role.',
      );
    }
    if (params.role === StaffRole.OWNER && !actorIsOwner) {
      throw new ForbiddenException('Only an owner can assign owner');
    }

    const demotingOwner =
      user.role === StaffRole.OWNER &&
      !!params.role &&
      params.role !== StaffRole.OWNER;
    const suspendingOwner =
      user.role === StaffRole.OWNER &&
      params.staffStatus === StaffStatus.SUSPENDED;

    if (demotingOwner || suspendingOwner) {
      const owners = await this.prisma.user.count({
        where: { role: StaffRole.OWNER, staffStatus: StaffStatus.ACTIVE },
      });
      if (owners <= 1) {
        throw new BadRequestException('Cannot demote or suspend the last OWNER');
      }
    }

    let consoleRoleId = params.consoleRoleId;
    let role = params.role;

    if (role === StaffRole.OWNER) {
      consoleRoleId = null;
    } else if (demotingOwner) {
      if (!consoleRoleId) {
        throw new BadRequestException(
          'Assign a console role when demoting an owner',
        );
      }
    }

    if (user.role === StaffRole.OWNER && !demotingOwner && !role) {
      consoleRoleId = undefined;
    }

    if (consoleRoleId) {
      const cr = await this.prisma.consoleRole.findUnique({
        where: { id: consoleRoleId },
      });
      if (!cr) throw new NotFoundException('Console role not found');
      if (!role && user.role !== StaffRole.OWNER) {
        role = cr.name === 'Viewer' ? StaffRole.VIEWER : StaffRole.OPS;
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        ...(role ? { role } : {}),
        ...(params.staffStatus ? { staffStatus: params.staffStatus } : {}),
        ...(consoleRoleId !== undefined ? { consoleRoleId } : {}),
      },
      select: STAFF_SELECT,
    });
    await this.audit.record({
      actorId: params.actor.sub,
      actorEmail: params.actor.email,
      action: 'staff.update',
      entity: 'User',
      entityId: user.id,
      meta: {
        role: updated.role,
        staffStatus: updated.staffStatus,
        consoleRoleId: updated.consoleRoleId,
      },
    });
    return updated;
  }

  private sanitizePermissions(list: string[]) {
    const allowed = new Set<string>(CONSOLE_PERMISSIONS);
    return [...new Set(list.filter((p) => allowed.has(p)))];
  }
}
