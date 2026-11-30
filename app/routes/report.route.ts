import express from "express"
import AppDataSource from "../AppDataSource"
import { Games, GameType } from "../entity/Games"
import { ReportStatus, Reports } from "../entity/Reports"
import { SYSTEM_USER_IDS } from "../constants/systemUsers"
import { getAuthenticatedUser } from "../services/authorization/request.service"

export const reportRoute = express.Router()

reportRoute.post("/", async (req, res) => {
    try {
        const reporter = await getAuthenticatedUser(req)
        if (!reporter) {
            return res.sendStatus(401)
        }

        const gameId = Number(req.body?.gameId)
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : ""
        if (!Number.isSafeInteger(gameId) || gameId < 1 || reason.length < 3 || reason.length > 1000) {
            return res.status(400).send("Укажите игру и причину от 3 до 1000 символов.")
        }

        const game = await AppDataSource.getRepository(Games).findOne({
            where: { id: gameId },
            relations: { player1_id: true, player2_id: true }
        })
        if (!game || game.game_type !== GameType.PVP) {
            return res.status(404).send("PvP-игра не найдена.")
        }

        const player1Id = game.player1_id.id
        const player2Id = game.player2_id.id
        const reportedUserId = player1Id === reporter.id
            ? player2Id
            : player2Id === reporter.id
                ? player1Id
                : null
        if (reportedUserId === null || SYSTEM_USER_IDS.includes(reportedUserId)) {
            return res.status(403).send("На этого игрока нельзя пожаловаться.")
        }

        await AppDataSource.getRepository(Reports).save({
            reporter: { id: reporter.id },
            reported: { id: reportedUserId },
            game: { id: game.id },
            reason
        })
        return res.status(201).send("Жалоба отправлена администратору.")
    } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
            return res.status(409).send("Вы уже отправили жалобу на этого игрока в этой игре.")
        }
        console.error(error)
        return res.status(500).send("Ошибка сервера.")
    }
})
