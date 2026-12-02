import { randomUUID } from "crypto"
import AppDataSource from "../AppDataSource"
import { ACTION, GameMoves } from "../entity/GameMoves"
import { GameType, Games, STATUS } from "../entity/Games"
import { UserStats } from "../entity/UserStats"
import { Users } from "../entity/Users"
import { AI_LOGIN, AI_USER_ID, DRAW_USER_ID } from "../constants/systemUsers"
import { hashPassword } from "../services/authorization/jwt.service"

const demoPlayers = [
    { login: "seed_anton", ratingAi: 85, ratingPvp: 110 },
    { login: "seed_maria", ratingAi: 120, ratingPvp: 95 },
    { login: "seed_ivan", ratingAi: 70, ratingPvp: 135 },
    { login: "seed_elena", ratingAi: 145, ratingPvp: 80 },
    { login: "seed_dmitry", ratingAi: 100, ratingPvp: 125 },
]

type GameFixture = {
    type: GameType
    player1Login?: string
    player2Login: string
    winner: "player1" | "player2" | "draw"
    player1Score: number
    player2Score: number
    startedAt: Date
}

function createFixtures(): GameFixture[] {
    const fixtures: GameFixture[] = []
    const startDate = Date.UTC(2026, 9, 1, 10)

    for (let index = 0; index < 15; index += 1) {
        const type = index % 3 === 0 ? GameType.AI : GameType.PVP
        const player2Login = type === GameType.AI
            ? AI_LOGIN
            : demoPlayers[index % demoPlayers.length].login
        const result = index % 5

        fixtures.push({
            type,
            player2Login,
            winner: result === 2 ? "draw" : result === 1 ? "player2" : "player1",
            player1Score: [21, 17, 19, 20, 21][index % 5],
            player2Score: [18, 20, 19, 17, 18][index % 5],
            startedAt: new Date(startDate + index * 60 * 60 * 1000),
        })
    }

    for (let index = 0; index < demoPlayers.length * 2; index += 1) {
        const player1 = demoPlayers[index % demoPlayers.length]
        const player2 = demoPlayers[(index + 1 + Math.floor(index / demoPlayers.length)) % demoPlayers.length]
        const result = index % 4

        fixtures.push({
            type: GameType.PVP,
            player1Login: player1.login,
            player2Login: player2.login,
            winner: result === 3 ? "draw" : result % 2 === 0 ? "player1" : "player2",
            player1Score: [20, 18, 21, 19][index % 4],
            player2Score: [17, 21, 18, 19][index % 4],
            startedAt: new Date(startDate + (15 + index) * 60 * 60 * 1000),
        })
    }

    return fixtures
}

function cardName(value: number) {
    return value === 11 ? "T" : String(value)
}

async function updatePlayerStats(
    statsRepository: ReturnType<typeof AppDataSource.getRepository<UserStats>>,
    playerId: number,
    result: "win" | "loss" | "draw",
    gameType: GameType
) {
    if (playerId === AI_USER_ID || playerId === DRAW_USER_ID) return

    const stats = await statsRepository.findOneBy({ id: playerId })
    if (!stats) {
        throw new Error(`Missing stats row for player ${playerId}`)
    }

    if (result === "draw") {
        stats.draws += 1
    } else if (result === "win") {
        stats.wins += 1
        if (gameType === GameType.AI) stats.rating_ai += 5
        else stats.rating_pvp += 5
    } else {
        stats.losses += 1
        if (gameType === GameType.AI) stats.rating_ai = Math.max(0, stats.rating_ai - 10)
        else stats.rating_pvp = Math.max(0, stats.rating_pvp - 10)
    }
    await statsRepository.save(stats)
}

async function seedDemoData() {
    const result = await AppDataSource.transaction(async (manager) => {
        const users = manager.getRepository(Users)
        const stats = manager.getRepository(UserStats)
        const games = manager.getRepository(Games)
        const moves = manager.getRepository(GameMoves)

        const andrey = await users.findOneBy({ login: "andrey" })
        if (!andrey) {
            throw new Error('Account "andrey" was not found. No demo data was created.')
        }

        const andreyStats = await stats.findOneBy({ id: andrey.id })
        if (!andreyStats) {
            await stats.save(stats.create({ id: andrey.id }))
        }

        const players = new Map<string, Users>([["andrey", andrey]])
        for (const demoPlayer of demoPlayers) {
            let player = await users.findOneBy({ login: demoPlayer.login })
            if (!player) {
                player = await users.save(users.create({
                    login: demoPlayer.login,
                    password: hashPassword(randomUUID()),
                }))
            }

            players.set(player.login, player)
            const playerStats = await stats.findOneBy({ id: player.id })
            if (!playerStats) {
                await stats.save(stats.create({
                    id: player.id,
                    rating_ai: demoPlayer.ratingAi,
                    rating_pvp: demoPlayer.ratingPvp,
                }))
            }
        }

        const fixtures = createFixtures()
        let insertedGames = 0
        for (const [index, fixture] of fixtures.entries()) {
            const player1Login = fixture.player1Login ?? "andrey"
            const player1 = players.get(player1Login)
            const player2 = fixture.player2Login === AI_LOGIN
                ? { id: AI_USER_ID } as Users
                : players.get(fixture.player2Login)

            if (!player1 || !player2) {
                throw new Error(`Could not resolve seeded game players for fixture ${index}.`)
            }

            const existing = await games.findOne({
                where: {
                    game_type: fixture.type,
                    player1_id: { id: player1.id },
                    player2_id: { id: player2.id },
                    started_at: fixture.startedAt,
                },
                select: { id: true },
            })
            if (existing) continue

            const winnerId = fixture.winner === "draw"
                ? DRAW_USER_ID
                : fixture.winner === "player1"
                    ? player1.id
                    : player2.id
            const game = await games.save(games.create({
                game_type: fixture.type,
                player1_id: { id: player1.id },
                player2_id: { id: player2.id },
                winner_id: { id: winnerId },
                status: STATUS.FINISHED,
                player1_score: fixture.player1Score,
                player2_score: fixture.player2Score,
                started_at: fixture.startedAt,
                ended_at: new Date(fixture.startedAt.getTime() + 5 * 60 * 1000),
            }))

            const player1FirstCardValue = fixture.player1Score - 10
            const player2FirstCardValue = fixture.player2Score - 10
            const gameMoves = [
                { player: player1, action: ACTION.TAKE, score: player1FirstCardValue, card: `${cardName(player1FirstCardValue)} hearts` },
                { player: player2, action: ACTION.TAKE, score: player2FirstCardValue, card: `${cardName(player2FirstCardValue)} clubs` },
                { player: player1, action: ACTION.TAKE, score: fixture.player1Score, card: "10 diamonds" },
                { player: player2, action: ACTION.TAKE, score: fixture.player2Score, card: "10 peaks" },
                { player: player1, action: ACTION.PASS, score: fixture.player1Score },
                { player: player2, action: ACTION.PASS, score: fixture.player2Score },
            ]
            await moves.save(gameMoves.map((move, step_number) => moves.create({
                game_id: { id: game.id },
                player_id: { id: move.player.id },
                step_number,
                action: move.action,
                point_after_move: move.score,
                card_drawn: "card" in move ? move.card : undefined,
                created_at: new Date(fixture.startedAt.getTime() + (step_number + 1) * 30 * 1000),
            })))

            if (fixture.winner === "draw") {
                await updatePlayerStats(stats, player1.id, "draw", fixture.type)
                await updatePlayerStats(stats, player2.id, "draw", fixture.type)
            } else {
                const winner = fixture.winner === "player1" ? player1 : player2
                const loser = fixture.winner === "player1" ? player2 : player1
                await updatePlayerStats(stats, winner.id, "win", fixture.type)
                await updatePlayerStats(stats, loser.id, "loss", fixture.type)
            }
            insertedGames += 1
        }

        return { insertedGames, demoPlayers: demoPlayers.length }
    })

    console.log(`Seeded ${result.demoPlayers} demo players and ${result.insertedGames} new games.`)
}

try {
    await AppDataSource.initialize()
    await seedDemoData()
} catch (error) {
    console.error("Failed to seed demo data:", error)
    process.exitCode = 1
} finally {
    if (AppDataSource.isInitialized) {
        await AppDataSource.destroy()
    }
}
