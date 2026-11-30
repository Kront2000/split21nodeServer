import AppDataSource from "../AppDataSource"
import { ensureSystemUsers } from "./seed"

try {
    await AppDataSource.initialize()
    const users = await AppDataSource.query('SELECT COALESCE(MAX(id), 2) AS max_id FROM "users"')
    const previousMaxUserId = Number(users[0].max_id)

    await AppDataSource.query(
        'TRUNCATE TABLE "game_moves", "games", "user_stats", "users" RESTART IDENTITY CASCADE'
    )
    await ensureSystemUsers()
    await AppDataSource.query(
        "SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT MAX(id) FROM users), $1), true)",
        [previousMaxUserId]
    )
    console.log('Database cleared; "Гость" (1), "Ничья" (2), and "ИИ" (3) created.')
} catch (error) {
    console.error("Failed to reset database:", error)
    process.exitCode = 1
} finally {
    if (AppDataSource.isInitialized) {
        await AppDataSource.destroy()
    }
}
