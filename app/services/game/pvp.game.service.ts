import { Event } from "./PVPGameRoom"
import WebSocket from "ws";
import PVPGameRoom from "./PVPGameRoom";
import * as userService from "../user/user.service";



interface PlayerInQueue {
    ws: WebSocket,
    player_id?: number
}

export class PVPGameService {
    static instance: PVPGameService
    playerQueue: PlayerInQueue[] = []
    gameRoomMap = new Map<WebSocket[], PVPGameRoom>()
    private connectingPlayers = new Map<WebSocket, number>()

    constructor() {
        if (PVPGameService.instance) {
            return PVPGameService.instance
        }
        PVPGameService.instance = this
    }

    async onConnect(ws: WebSocket, player_Id: number | null) {
        if (player_Id && await userService.isUserBanned(player_Id)) {
            ws.send(JSON.stringify({ info: "banned" }))
            ws.close(4003, "PVP_BANNED")
            return
        }
        if (player_Id) {
            this.connectingPlayers.set(ws, player_Id)
        }
        console.log("соединение какоето")
        setTimeout(async () => {
            try {
                if (ws.readyState === WebSocket.OPEN) {
                    if (player_Id && await userService.isUserBanned(player_Id)) {
                        this.connectingPlayers.delete(ws)
                        ws.close(4003, "PVP_BANNED")
                        return
                    }
                    this.connectingPlayers.delete(ws)
                    this.findGame(ws, player_Id)
                    ws.send(JSON.stringify({ whoseTurn: "start", info: "finding enemy" }))
                    console.log("А вот теперь пойдёт")
                } else {
                    this.connectingPlayers.delete(ws)
                    console.log("Хуй там плавал")
                }
            } catch (error) {
                this.connectingPlayers.delete(ws)
                console.error(error)
                ws.close(1011, "SERVER_ERROR")
            }
        }, 1000)
        console.log("player is connected")
    }

    async onMessage(message: WebSocket.RawData, ws: WebSocket) {
        try {
            const playerId = this.getPlayerId(ws)
            if (playerId && await userService.isUserBanned(playerId)) {
                ws.close(4003, "PVP_BANNED")
                return
            }
            const parsedMessage = JSON.parse(String(message))
            if (!parsedMessage.event) {
                throw Error("invalidate data")
            }
            if (parsedMessage.event === "start") {
                let gameRoom: PVPGameRoom | null = null
                for (let arr of this.gameRoomMap) {
                    if (arr[0].includes(ws)) {
                        gameRoom = arr[1]
                    }
                }
                gameRoom?.playerIsReady(ws)
            } else {
                await this.madeStep(ws, parsedMessage.event)
                console.log("Сделан ход")
            }


        } catch (err) {
            console.log(err)
        }
    }

    onClose(ws: WebSocket) {
        this.connectingPlayers.delete(ws)
        this.playerQueue.forEach((value, key) => {
            if (value.ws === ws) {
                this.playerQueue.splice(key, 1)
                return
            }
        })

        let gameRoom: PVPGameRoom | null = null
        let key: WebSocket[] | null = null
        for (let arr of this.gameRoomMap) {
            if (arr[0].includes(ws)) {
                gameRoom = arr[1]
                key = arr[0]
            }
        }
        if (!gameRoom || !key) {
            new Error("Game room not found")
        } else if(gameRoom?.hasEnded) {
            gameRoom?.closeGame()
            this.gameRoomMap.delete(key)
        } else{
            gameRoom?.playerDisconnected(ws)
            this.gameRoomMap.delete(key)
        }
        
    }

    findGame(ws: WebSocket, player_id: number | null) {
        if (this.playerQueue.length === 0) {
            this.playerQueue.push({ ws: ws, player_id: player_id ? player_id : undefined })
            console.log("Кол-во игроков в очереди" + this.playerQueue.length)
        } else {
            const player2 = this.playerQueue.shift()
            if (player2) {
                this.gameRoomMap.set([ws, player2.ws], new PVPGameRoom(ws, player_id, player2.ws, player2.player_id ?? null))
                console.log("Кол-во игроков в очереди" + this.playerQueue.length)
                ws.send(JSON.stringify({ info: "enemy is founded", whoseTurn: "start" }))
                player2.ws.send(JSON.stringify({ info: "enemy is founded", whoseTurn: "start" }))
            } else {
                console.log("Пользователь не найден в очереди pvp.game.service")
            }
        }
    }

    banPlayer(playerId: number) {
        for (const [ws, connectingPlayerId] of this.connectingPlayers) {
            if (connectingPlayerId === playerId) {
                this.connectingPlayers.delete(ws)
                ws.close(4003, "PVP_BANNED")
            }
        }
        const queuedPlayers = this.playerQueue.filter((player) => player.player_id === playerId)
        this.playerQueue = this.playerQueue.filter((player) => player.player_id !== playerId)
        for (const player of queuedPlayers) {
            player.ws.close(4003, "PVP_BANNED")
        }
        for (const room of this.gameRoomMap.values()) {
            if (room.player1_Id === playerId && room.ws1.readyState === WebSocket.OPEN) {
                room.ws1.close(4003, "PVP_BANNED")
            }
            if (room.player2_Id === playerId && room.ws2.readyState === WebSocket.OPEN) {
                room.ws2.close(4003, "PVP_BANNED")
            }
        }
    }

    private getPlayerId(ws: WebSocket) {
        const queuedPlayer = this.playerQueue.find((player) => player.ws === ws)
        if (queuedPlayer) return queuedPlayer.player_id
        for (const room of this.gameRoomMap.values()) {
            if (room.ws1 === ws) return room.player1_Id || undefined
            if (room.ws2 === ws) return room.player2_Id || undefined
        }
        return undefined
    }

    async madeStep(ws: WebSocket, event: Event) {
        let gameRoom: PVPGameRoom | null = null
        for (let arr of this.gameRoomMap) {
            if (arr[0].includes(ws)) {
                gameRoom = arr[1]
            }
        }
        if (!gameRoom) {
            new Error("Game room not found")
        }
        await gameRoom?.madeStep(event, ws)
    }
}

export const pvpGameService = new PVPGameService()


