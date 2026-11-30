import crypto from 'crypto'
import dotenv from 'dotenv';
import { SYSTEM_USER_IDS } from "../../constants/systemUsers"
dotenv.config()

interface PayLoad {
    id: number,
    login: string,
}

export function getToken(payloadBody: PayLoad) {
    if (!process.env.SECRET_KEY) {
        throw new Error("The SECRET_KEY environment variable is not set.")
    }
    const header = { alg: 'HS256', typ: 'JWT' }
    const payload = JSON.stringify(payloadBody)
    let signature = `${encode(header)}.${encode(payload)}`
    const hashedSignature = crypto.createHmac("sha256", process.env.SECRET_KEY).update(signature).digest("base64url")
    return `${encode(header)}.${encode(payload)}.${hashedSignature}`
}

export function verifyToken(token: string) {
    if (!process.env.SECRET_KEY) {
        throw new Error("The SECRET_KEY environment variable is not set.")
    }
    if (typeof token !== "string") {
        return false
    }
    let parts = token.split('.')
    if (parts.length !== 3) {
        return false
    }
    if (crypto.createHmac("sha256", process.env.SECRET_KEY).update(`${parts[0]}.${parts[1]}`).digest("base64url") !== parts[2]) {
        return false
    } else {
        const payload = JSON.parse(decode(parts[1])) as PayLoad
        return SYSTEM_USER_IDS.includes(payload.id) ? false : payload
    }
}

export function hashPassword(password: string) {
    return crypto.createHash("sha256").update(password).digest("base64url")
}

function encode(data: any): string {
    let jsonData = JSON.stringify(data)
    const buffer = Buffer.from(jsonData)
    return buffer.toString("base64url")
}

function decode(string: string): string {
    let buffer = Buffer.from(string, "base64url")
    return JSON.parse(buffer.toString())
}
