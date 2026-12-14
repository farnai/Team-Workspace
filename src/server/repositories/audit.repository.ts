import 'server-only'
import type { AuditAction, Prisma, PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { logAuditEvent, type LogAuditOptions } from '@/lib/audit'

type Db = PrismaClient | Prisma.TransactionClient

export interface UserAuditQueryParams {
  actorId: string
  excludeUserEntities?: boolean
  startDate?: Date
  endDate?: Date
  actions?: AuditAction[]
  search?: string
  take?: number
}

export const auditRepository = {
  log(options: Omit<LogAuditOptions, 'tx'>, db?: Db) {
    const tx = db && 'auditEvent' in db && db !== prisma ? (db as Prisma.TransactionClient) : undefined
    return logAuditEvent({ ...options, tx })
  },

  async findUserAuditHistory(params: UserAuditQueryParams, db: Db = prisma) {
    const where: Prisma.AuditEventWhereInput = {
      actorId: params.actorId,
    }

    if (params.excludeUserEntities) {
      where.entityType = { not: 'USER' }
    }

    if (params.actions && params.actions.length > 0) {
      where.action = { in: params.actions }
    }

    if (params.startDate || params.endDate) {
      where.createdAt = {
        ...(params.startDate ? { gte: params.startDate } : {}),
        ...(params.endDate ? { lte: params.endDate } : {}),
      }
    }

    if (params.search && params.search.trim()) {
      const q = params.search.trim()
      const numMatch = q.replace(/^#/, '')
      const parsedNum = /^\d+$/.test(numMatch) ? parseInt(numMatch, 10) : null

      where.OR = [
        { reason: { contains: q, mode: 'insensitive' } },
        { entityType: { contains: q, mode: 'insensitive' } },
        { task: { title: { contains: q, mode: 'insensitive' } } },
        ...(parsedNum !== null ? [{ task: { taskNumber: parsedNum } }] : []),
      ]
    }

    return db.auditEvent.findMany({
      where,
      take: params.take ?? 400,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, name: true, avatarUrl: true, role: true } },
        task: {
          select: {
            id: true,
            taskNumber: true,
            title: true,
            type: true,
            status: true,
            project: {
              select: {
                id: true,
                name: true,
                color: true,
              },
            },
          },
        },
      },
    })
  },
}

