import { randomUUID } from "crypto"
import AppDataSource from '../AppDataSource'
import { UserRole, Users } from "../entity/Users"
import { UserStats } from "../entity/UserStats"
import { hashPassword } from "../services/authorization/jwt.service"
import { In } from "typeorm"
import {
    AI_LOGIN,
    AI_USER_ID,
    DRAW_LOGIN,
    DRAW_USER_ID,
    GUEST_LOGIN,
    GUEST_USER_ID,
    SYSTEM_USER_IDS
} from "../constants/systemUsers"

const systemUsers = [
    { id: GUEST_USER_ID, login: GUEST_LOGIN },
    { id: DRAW_USER_ID, login: DRAW_LOGIN },
    { id: AI_USER_ID, login: AI_LOGIN }
]

export async function ensureSystemUsers() {
    await AppDataSource.transaction(async (manager) => {
        const users = manager.getRepository(Users)
        const usersToCreate: Users[] = []

        for (const systemUser of systemUsers) {
            const userById = await users.findOneBy({ id: systemUser.id })
            const userByLogin = await users.findOneBy({ login: systemUser.login })

            if (userById && userById.login !== systemUser.login) {
                throw new Error(`User ID ${systemUser.id} is reserved; run "npm run db:reset".`)
            }

            if (userByLogin && userByLogin.id !== systemUser.id) {
                throw new Error(`Login "${systemUser.login}" is reserved; run "npm run db:reset".`)
            }
            if (!userById) {
                usersToCreate.push(users.create({
                    id: systemUser.id,
                    login: systemUser.login,
                    password: hashPassword(randomUUID())
                }))
            }
        }

        if (usersToCreate.length > 0) {
            await users.save(usersToCreate)
            await manager.query(
                "SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users), true)"
            )
        }

        await manager.delete(UserStats, { id: In([GUEST_USER_ID, DRAW_USER_ID, AI_USER_ID]) })
    })
}

export async function ensureAdminUser() {
    const login = process.env.ADMIN_LOGIN
    const password = process.env.ADMIN_PASSWORD

    if (!login && !password) {
        console.warn("Admin is not configured. Set ADMIN_LOGIN and ADMIN_PASSWORD to create an admin account.")
        return
    }
    if (!login || login.length < 4 || !password || password.length < 8) {
        throw new Error("ADMIN_LOGIN must be at least 4 characters and ADMIN_PASSWORD at least 8 characters.")
    }

    await AppDataSource.transaction(async (manager) => {
        const users = manager.getRepository(Users)
        const user = await users.findOneBy({ login })
        if (user && SYSTEM_USER_IDS.includes(user.id)) {
            throw new Error("The configured admin login is reserved for a system user.")
        }

        if (user) {
            user.role = UserRole.ADMIN
            await users.save(user)
            return
        }

        const admin = users.create({
            login,
            password: hashPassword(password),
            role: UserRole.ADMIN,
        })
        await users.save(admin)
        await manager.save(manager.create(UserStats, { id: admin.id }))
    })
}

