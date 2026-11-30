import type { Request } from "express"
import AppDataSource from "../../AppDataSource"
import { Users } from "../../entity/Users"
import * as jwt from "./jwt.service"

export async function getAuthenticatedUser(req: Request) {
    const token = req.cookies?.accessToken
    const payload = token ? jwt.verifyToken(token) : false
    if (!payload) {
        return null
    }

    return AppDataSource.getRepository(Users).findOne({
        where: { id: payload.id }
    })
}
