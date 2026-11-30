import express from "express"
import { ILike, In, Not } from "typeorm"
import AppDataSource from "../AppDataSource"
import { SYSTEM_USER_IDS } from "../constants/systemUsers"
import { ReportStatus, Reports } from "../entity/Reports"
import { UserRole, Users } from "../entity/Users"
import { getAuthenticatedUser } from "../services/authorization/request.service"
import { getGamesByPlayerId } from "../services/sories/stories.service"
import { pvpGameService } from "../services/game/pvp.game.service"

export const adminRoute = express.Router()

async function isAdmin(req: express.Request, res: express.Response) {
    const user = await getAuthenticatedUser(req)
    if (!user) {
        res.sendStatus(401)
        return false
    }
    if (user.role !== UserRole.ADMIN) {
        res.sendStatus(403)
        return false
    }
    return true
}

function getBanExpiry(durationMinutes: unknown): Date | null | undefined {
    if (durationMinutes === undefined || durationMinutes === null) return null
    if (typeof durationMinutes !== "number" || !Number.isSafeInteger(durationMinutes) || durationMinutes < 1) {
        return undefined
    }
    const bannedUntil = new Date(Date.now() + durationMinutes * 60_000)
    return Number.isNaN(bannedUntil.getTime()) ? undefined : bannedUntil
}

adminRoute.get("/users", async (req, res) => {
    try {
        if (!await isAdmin(req, res)) return

        const search = typeof req.query.search === "string" ? req.query.search.trim() : ""
        const users = await AppDataSource.getRepository(Users).find({
            where: {
                id: Not(In(SYSTEM_USER_IDS)),
                ...(search ? { login: ILike(`%${search}%`) } : {})
            },
            select: { id: true, login: true, role: true, is_banned: true, banned_until: true },
            order: { login: "ASC" },
            take: 50
        })
        const now = new Date()
        return res.send(users.map((user) => ({
            ...user,
            is_banned: user.is_banned && (!user.banned_until || user.banned_until > now)
        })))
    } catch (error) {
        console.error(error)
        return res.status(500).send("Ошибка сервера.")
    }
})

adminRoute.patch("/users/:id/ban", async (req, res) => {
    try {
        if (!await isAdmin(req, res)) return
        const userId = Number(req.params.id)
        const banned = req.body?.banned
        if (!Number.isSafeInteger(userId) || userId < 1 || typeof banned !== "boolean" || SYSTEM_USER_IDS.includes(userId)) {
            return res.status(400).send("Некорректные данные.")
        }

        const bannedUntil = banned ? getBanExpiry(req.body?.durationMinutes) : null
        if (bannedUntil === undefined) {
            return res.status(400).send("Укажите длительность бана в минутах (целое число больше нуля) или оставьте бан бессрочным.")
        }

        const result = await AppDataSource.getRepository(Users).update(
            { id: userId },
            { is_banned: banned, banned_until: bannedUntil }
        )
        if (result.affected === 0) {
            return res.status(404).send("Игрок не найден.")
        }
        if (banned) {
            pvpGameService.banPlayer(userId)
        }
        return res.send({ is_banned: banned, banned_until: bannedUntil })
    } catch (error) {
        console.error(error)
        return res.status(500).send("Ошибка сервера.")
    }
})

adminRoute.get("/users/:id/games", async (req, res) => {
    try {
        if (!await isAdmin(req, res)) return
        const userId = Number(req.params.id)
        if (!Number.isSafeInteger(userId) || userId < 1) {
            return res.status(400).send("Некорректный пользователь.")
        }
        const user = await AppDataSource.getRepository(Users).findOne({
            where: { id: userId },
            select: { id: true }
        })
        if (!user) {
            return res.status(404).send("Игрок не найден.")
        }

        return res.send(await getGamesByPlayerId(userId))
    } catch (error) {
        console.error(error)
        return res.status(500).send("Ошибка сервера.")
    }
})

adminRoute.get("/reports", async (req, res) => {
    try {
        if (!await isAdmin(req, res)) return

        const reports = await AppDataSource.getRepository(Reports).find({
            where: { status: ReportStatus.PENDING },
            relations: { reporter: true, reported: true, game: true },
            select: {
                id: true,
                reason: true,
                status: true,
                created_at: true,
                reporter: { id: true, login: true },
                reported: { id: true, login: true, is_banned: true },
                game: { id: true, started_at: true }
            },
            order: { created_at: "DESC" },
            take: 100
        })
        return res.send(reports)
    } catch (error) {
        console.error(error)
        return res.status(500).send("Ошибка сервера.")
    }
})

adminRoute.patch("/reports/:id", async (req, res) => {
    try {
        if (!await isAdmin(req, res)) return
        const reportId = Number(req.params.id)
        const action = req.body?.action
        if (!Number.isSafeInteger(reportId) || reportId < 1 || (action !== "ban" && action !== "dismiss")) {
            return res.status(400).send("Некорректное действие.")
        }
        const bannedUntil = action === "ban" ? getBanExpiry(req.body?.durationMinutes) : null
        if (bannedUntil === undefined) {
            return res.status(400).send("Укажите длительность бана в минутах (целое число больше нуля) или оставьте бан бессрочным.")
        }

        const reportedUserId = await AppDataSource.transaction(async (manager) => {
            const report = await manager.getRepository(Reports).findOne({
                where: { id: reportId },
                relations: { reported: true }
            })
            if (!report || report.status !== ReportStatus.PENDING) {
                return null
            }

            if (action === "ban") {
                await manager.getRepository(Users).update(
                    { id: report.reported.id },
                    { is_banned: true, banned_until: bannedUntil }
                )
                report.status = ReportStatus.BANNED
            } else {
                report.status = ReportStatus.DISMISSED
            }
            await manager.getRepository(Reports).save(report)
            return action === "ban" ? report.reported.id : 0
        })
        if (reportedUserId === null) {
            return res.status(404).send("Жалоба уже обработана или не найдена.")
        }
        if (reportedUserId !== 0) {
            pvpGameService.banPlayer(reportedUserId)
        }
        return res.send({ status: action === "ban" ? ReportStatus.BANNED : ReportStatus.DISMISSED })
    } catch (error) {
        console.error(error)
        return res.status(500).send("Ошибка сервера.")
    }
})
