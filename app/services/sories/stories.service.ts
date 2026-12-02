import { Between, FindOptionsWhere, In, IsNull, LessThanOrEqual, MoreThanOrEqual, Not } from "typeorm"
import AppDataSource from "../../AppDataSource"
import { GameMoves } from "../../entity/GameMoves"
import { Games, GameType } from "../../entity/Games"
import { DRAW_USER_ID, SYSTEM_USER_IDS } from "../../constants/systemUsers"

export async function getGamesByPlayerId(id: number, type?: string, result?: string, from?: string, to?: string) {
    if (SYSTEM_USER_IDS.includes(id)) {
        return []
    }

    const filters: FindOptionsWhere<Games> = {}

    switch (type) {
        case "ai":
            filters.game_type = GameType.AI
            break
        case "pvp":
            filters.game_type = GameType.PVP
            break
    }

    if (from && to) {
        filters.ended_at = Between(new Date(from), new Date(to));
    } else if (from) {
        filters.ended_at = MoreThanOrEqual(new Date(from));
    } else if (to) {
        filters.ended_at = LessThanOrEqual(new Date(to));
    }

    const playerFilters: FindOptionsWhere<Games>[] = [
        { player1_id: { id } },
        { player2_id: { id } }
    ]
    const where: FindOptionsWhere<Games>[] = []

    for (const playerFilter of playerFilters) {
        const baseFilter = { ...filters, ...playerFilter }

        switch (result) {
            case "win":
                where.push({ ...baseFilter, winner_id: { id } })
                break
            case "defeat":
                where.push({ ...baseFilter, winner_id: Not(In([id, DRAW_USER_ID])) })
                where.push({ ...baseFilter, winner_id: IsNull() })
                break
            case "draw":
                where.push({ ...baseFilter, winner_id: { id: DRAW_USER_ID } })
                break
            default:
                where.push(baseFilter)
        }
    }

    const resp = await AppDataSource.getRepository(Games).find({
        relations: {
            winner_id: true,
            player1_id: true,
            player2_id: true
        },
        select: {
            id: true,
            game_type: true,
            ended_at: true,
            winner_id: {
                login: true,
                id: true
            },
            player1_id: {
                login: true
            },
            player2_id: {
                login: true
            },
            status: true
        },
        where: where,
        order: {
            ended_at: "DESC",
            id: "DESC"
        }
    })
    return resp
}

export async function getGameById(id: number) {
    const resp = await AppDataSource.getRepository(GameMoves).find({
        relations: {
            player_id: true,
        },
        select: {
            action: true,
            card_drawn: true,
            created_at: true,
            point_after_move: true,
            player_id: {
                login: true,
            }
        },
        where: {
            game_id: {
                id: id
            }
        },
        order: {
            step_number: "ASC"
        }
    })
    return resp
}