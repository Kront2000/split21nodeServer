import WebSocket from "ws";
import { randomaizer } from '../../utils/randomaizer'
import { deck } from './gameConsts'
import * as userService from '../user/user.service'
import * as gameService from './game.service'
import { PVPGameService, pvpGameService } from "./pvp.game.service";
import { DRAW_USER_ID, GUEST_LOGIN, GUEST_USER_ID } from "../../constants/systemUsers"



export interface Card {
    id: number;
    name: string;
    suit: string;
    value: number;
}

interface SendMessage {
    enemyEvent?: Event,
    win?: "none" | "user" | "enemy",
    winMessage?: string,
    userDeck?: Card[],
    enemyDeck?: Card[],
    takeCard?: Card,
    countOfDeckEnemy?: number,
    enemyMessage?: string,
    whoseTurn?: string,
    info?: string,
    enemyName?: string,
    enemyRating?: string,
    enemyId?: number,
    gameId?: number
}

type WhoseTurnEnum = 'player1' | 'player2'

export type Event = "take" | "pass"

export default class PVPGameRoom {
    ws1: WebSocket
    ws2: WebSocket
    player1_Id: number = 0
    player2_Id: number = 0
    hasStart = false
    whoseTurn: WhoseTurnEnum = "player1"
    stepCount = 0
    historyOfGame: string[] = []
    cardsOfPlayer1: Card[] = []
    cardsOfPlayer2: Card[] = []
    player1IsPass = false
    player2IsPass = false
    mainDeck: Card[] = []
    gameId: number = 0
    ratingPlayer1BeforeGame: number = 0
    ratingPlayer2BeforeGame: number = 0
    player1_isReady: boolean = false
    player2_isReady: boolean = false
    hasEnded = false

    constructor(ws1: WebSocket, player1_Id: number | null = null, ws2: WebSocket, player2_Id: number | null) {
        this.mainDeck = deck.slice()
        this.ws1 = ws1
        this.ws2 = ws2
        this.player1_Id = player1_Id ? player1_Id : 0
        this.player2_Id = player2_Id ? player2_Id : 0
        console.log("Комната создана. player1_id: " + player1_Id + " player2_Id: " + player2_Id + "Кол-во комнат: " + PVPGameService.instance.gameRoomMap.size)
    }

    playerIsReady(ws: WebSocket) {
        if (ws == this.ws1) {
            this.player1_isReady = true
        } else if (ws == this.ws2) {
            this.player2_isReady = true
        }
        if (this.player1_isReady === true && this.player2_isReady === true) {
            this.startGame()
        }
    }

    get valueOfPlayer1Deck() {
        return this.cardsOfPlayer1.reduce((prev, curr) => { return prev += curr.value }, 0)
    }
    get valueOfPlayer2Deck() {
        return this.cardsOfPlayer2.reduce((prev, curr) => { return prev += curr.value }, 0)
    }

    closeGame() {
        if (!this.hasEnded) {
            this.send({ info: "game over" }, 'player1')
            this.send({ info: "game over" }, 'player2')
        }
    }

    playerDisconnected(disconnectedPlayer: WebSocket) {
        if (this.hasEnded) return

        gameService.abandonedGame(this.gameId)
        const opponent = disconnectedPlayer === this.ws1 ? this.ws2 : this.ws1
        if (opponent.readyState === WebSocket.OPEN) {
            opponent.send(JSON.stringify({ info: "enemy dicsonected" }))
        }
    }



    resetGame() {
        this.hasStart = false
        this.whoseTurn = "player1"
        this.stepCount = 0
        this.historyOfGame = []
        this.cardsOfPlayer1 = []
        this.cardsOfPlayer2 = []
        this.player1IsPass = false
        this.player2IsPass = false
        this.mainDeck = []
        this.mainDeck = deck.slice()
    }

    async startGame() {
        if (!this.hasStart) {
            if (this.player1_Id || this.player2_Id) {
                if (this.player1_Id) {
                    this.ratingPlayer1BeforeGame = await userService.getRatingById(this.player1_Id, "pvp") ?? 0
                }
                if (this.player2_Id) {
                    this.ratingPlayer2BeforeGame = await userService.getRatingById(this.player2_Id, "pvp") ?? 0
                }
                this.gameId = await gameService.createGame(
                    this.player1_Id || GUEST_USER_ID,
                    this.player2_Id || GUEST_USER_ID,
                    "pvp",
                    this.ratingPlayer1BeforeGame,
                    this.ratingPlayer2BeforeGame
                )

            }

            if (this.player1_Id) {
                userService.getUserData(this.player1_Id).then((data) => {
                    this.send({
                        enemyName: data?.login,
                        enemyRating: (this.ratingPlayer1BeforeGame).toString(),
                        enemyId: this.player1_Id || undefined,
                        gameId: this.gameId || undefined
                    }, "player2")
                })
            } else {
                this.send({
                    enemyName: GUEST_LOGIN,
                }, "player2")
            }

            if (this.player2_Id) {
                userService.getUserData(this.player2_Id).then((data) => {
                    this.send({
                        enemyName: data?.login,
                        enemyRating: (this.ratingPlayer2BeforeGame).toString(),
                        enemyId: this.player2_Id || undefined,
                        gameId: this.gameId || undefined
                    }, "player1")
                })
            } else {
                this.send({
                    enemyName: GUEST_LOGIN,
                }, "player1")
            }

            this.hasStart = true
            let card = this.player2TakeCard();
            this.setHistoryOfGame("Начало игры");
            this.setHistoryOfGame(`Игрок 2 получил - ${card.name} ${card.suit}`)

            card = this.player1TakeCard();

            this.send({
                takeCard: card,
                whoseTurn: "user",
                userDeck: this.cardsOfPlayer1,
                countOfDeckEnemy: this.cardsOfPlayer2.length,
            }, "player1")

            this.send({
                whoseTurn: "enemy",
                userDeck: this.cardsOfPlayer2,
                countOfDeckEnemy: this.cardsOfPlayer1.length
            }, "player2")

        }
    }

    player1TakeCard() {
        let index = randomaizer(0, this.mainDeck.length - 1);
        const card = this.mainDeck[index]
        this.addCardToPlayer1Deck(this.mainDeck[index]);
        this.mainDeck.splice(index, 1)
        if (this.player1_Id || this.player2_Id) {
            gameService.madeStep(this.gameId, this.player1_Id || GUEST_USER_ID, "take", this.stepCount, this.valueOfPlayer1Deck, card.name + " " + card.suit)
        }
        this.stepCount += 1
        return card
    }
    //КОСЯК
    player2TakeCard() {
        let index = randomaizer(0, this.mainDeck.length - 1);
        const card = this.mainDeck[index]
        this.addCardToPlayer2Deck(this.mainDeck[index]);
        this.mainDeck.splice(index, 1)
        if (this.player1_Id || this.player2_Id) {
            gameService.madeStep(this.gameId, this.player2_Id || GUEST_USER_ID, "take", this.stepCount, this.valueOfPlayer2Deck, card.name + " " + card.suit)
        }
        this.stepCount += 1
        return card
    }
    setPlayer1IsPass() {
        this.player1IsPass = true
    }
    setPlayer2IsPass() {
        this.player2IsPass = true
    }
    deleteCardFromMainDeck(id: number) {
        this.mainDeck = this.mainDeck.filter((card) => card.id !== id)
    }
    addCardToPlayer1Deck(card: Card) {
        this.cardsOfPlayer1.push(card)
    }
    addCardToPlayer2Deck(card: Card) {
        this.cardsOfPlayer2.push(card)
    }
    incrementStepCount() {
        this.stepCount += 1
    }
    setWhoseTurn(who: WhoseTurnEnum) {
        this.whoseTurn = who
    }

    setHistoryOfGame(event: string) {
        this.historyOfGame.push(event)
    }

    async win(who: "player1" | "player2" | "none") {
        this.hasEnded = true
        if (who !== "none") {
            if (this.player1_Id !== 0) {
                await userService.setRatingById(
                    this.player1_Id,
                    userService.calculatePoints(this.ratingPlayer1BeforeGame, who === "player1"),
                    "pvp"
                )
            }
            if (this.player2_Id !== 0) {
                await userService.setRatingById(
                    this.player2_Id,
                    userService.calculatePoints(this.ratingPlayer2BeforeGame, who === "player2"),
                    "pvp"
                )
            }
        }
        if (this.gameId !== 0) {
            const winnerId = who === "none"
                ? DRAW_USER_ID
                : who === "player1"
                    ? this.player1_Id || GUEST_USER_ID
                    : this.player2_Id || GUEST_USER_ID
            await gameService.finishGame(winnerId, this.gameId)
        }
    }

    async finishByScore() {
        let winner: "player1" | "player2" | "none"

        if (this.valueOfPlayer1Deck === this.valueOfPlayer2Deck) {
            winner = "none"
            this.setHistoryOfGame("Ничья")
        } else {
            winner = this.valueOfPlayer1Deck > this.valueOfPlayer2Deck ? "player1" : "player2"
            this.setHistoryOfGame(`Игрок ${winner === "player1" ? "1" : "2"} набрал больше очков и выиграл`)
        }

        await this.win(winner)

        if (winner === "none") {
            this.send({
                win: "none",
                winMessage: "Ничья!",
                enemyDeck: this.cardsOfPlayer2
            }, "player1")
            this.send({
                win: "none",
                winMessage: "Ничья!",
                enemyDeck: this.cardsOfPlayer1
            }, "player2")
            return
        }

        const player1Wins = winner === "player1"
        this.send({
            win: player1Wins ? "user" : "enemy",
            winMessage: player1Wins
                ? "Вы набрали больше очков чем противник. Вы выиграли :)"
                : "Противник набрал больше очков чем вы. Вы проиграли :(",
            enemyDeck: this.cardsOfPlayer2
        }, "player1")
        this.send({
            win: player1Wins ? "enemy" : "user",
            winMessage: player1Wins
                ? "Противник набрал больше очков чем вы. Вы проиграли :("
                : "Вы набрали больше очков чем противник. Вы выиграли :)",
            enemyDeck: this.cardsOfPlayer1
        }, "player2")
    }

    send(props: SendMessage, to: "player1" | "player2") {
        if (to === "player1") {
            this.ws1.send(JSON.stringify({ countMainDeck: this.mainDeck.length, ...props }))
        } else {
            this.ws2.send(JSON.stringify({ countMainDeck: this.mainDeck.length, ...props }))
        }

    }

    async madeStep(event: Event, ws: WebSocket) {
        if (ws == this.ws1 && this.whoseTurn === "player1") {
            await this.madeStepPlayer1(event)
        } else if (ws == this.ws2 && this.whoseTurn === "player2") {
            await this.madeStepPlayer2(event)
        }
    }

    async madeStepPlayer1(event: Event): Promise<void> {
        this.setWhoseTurn("player2")
        this.ws1.send(JSON.stringify({ whoseTurn: "player2" }))
        if (event == "take") {
            const card = this.player1TakeCard()
            this.send({
                takeCard: card,
                userDeck: this.cardsOfPlayer1,
                countOfDeckEnemy: this.cardsOfPlayer2.length
            }, "player1")
            this.setHistoryOfGame("Игрок 1 взял карту")
            if (this.valueOfPlayer1Deck > 21) {
                this.setHistoryOfGame("Игрок 1 набрал больше 21-го очка. Игрок проиграл")
                await this.win("player2");
                this.send({
                    win: "enemy",
                    winMessage: "Вы набрали больше 21-го очка. Вы проиграли :(",
                    enemyDeck: this.cardsOfPlayer2
                }, "player1")
                this.send({
                    win: "user",
                    winMessage: "Противник набрал больше 21-го очка. Вы выйграли!! :)",
                    enemyDeck: this.cardsOfPlayer1
                }, "player2")
                return;
            } else {
                if (this.player2IsPass) {
                    this.setWhoseTurn("player1")
                    this.send({
                        countOfDeckEnemy: this.cardsOfPlayer2.length,
                        whoseTurn: "user"
                    }, "player1")
                    this.send({
                        countOfDeckEnemy: this.cardsOfPlayer1.length,
                        whoseTurn: "enemy"
                    }, "player2")
                } else {
                    this.setWhoseTurn("player2")
                    this.send({ whoseTurn: "enemy" }, "player1")
                    this.send({
                        countOfDeckEnemy: this.cardsOfPlayer1.length,
                        whoseTurn: "user"
                    }, "player2")
                }
            }

        } else if (event == "pass") {
            if (!this.player1IsPass && (this.player1_Id || this.player2_Id)) {
                gameService.madeStep(this.gameId, this.player1_Id || GUEST_USER_ID, "pass", this.stepCount, this.valueOfPlayer1Deck)
                this.stepCount++
            }
            this.player1IsPass = true
            this.setHistoryOfGame("Игрок 1 пасс")
            if (this.player2IsPass) {
                await this.finishByScore()
            } else {
                this.setWhoseTurn("player2")
                this.send({ whoseTurn: "enemy" }, "player1")
                this.send({ whoseTurn: "user" }, "player2")
            }
        }
    }

    async madeStepPlayer2(event: Event): Promise<void> {
        this.setWhoseTurn("player1")
        this.ws2.send(JSON.stringify({ whoseTurn: "player1" }))
        if (event == "take") {
            const card = this.player2TakeCard()
            this.send({
                takeCard: card,
                userDeck: this.cardsOfPlayer2,
                countOfDeckEnemy: this.cardsOfPlayer1.length
            }, "player2")
            this.setHistoryOfGame("Игрок 2 взял карту")
            if (this.valueOfPlayer2Deck > 21) {
                this.setHistoryOfGame("Игрок 2 набрал больше 21-го очка. Игрок 2 проиграл")
                await this.win("player1");
                this.send({
                    win: "enemy",
                    winMessage: "Вы набрали больше 21-го очка. Вы проиграли :(",
                    enemyDeck: this.cardsOfPlayer1
                }, "player2")
                this.send({
                    win: "user",
                    winMessage: "Противник набрал больше 21-го очка. Вы выйграли!! :)",
                    enemyDeck: this.cardsOfPlayer2
                }, "player1")
                return;
            } else {
                if (this.player1IsPass) {
                    this.setWhoseTurn("player2")
                    this.send({
                        countOfDeckEnemy: this.cardsOfPlayer1.length,
                        whoseTurn: "user"
                    }, "player2")
                    this.send({
                        countOfDeckEnemy: this.cardsOfPlayer2.length,
                        whoseTurn: "enemy"
                    }, "player1")
                } else {
                    this.setWhoseTurn("player1")
                    this.send({ whoseTurn: "enemy" }, "player2")
                    this.send({
                        countOfDeckEnemy: this.cardsOfPlayer2.length,
                        whoseTurn: "user"
                    }, "player1")
                }
            }

        } else if (event == "pass") {
            if (!this.player2IsPass && (this.player2_Id || this.player1_Id)) {
                gameService.madeStep(this.gameId, this.player2_Id || GUEST_USER_ID, "pass", this.stepCount, this.valueOfPlayer2Deck)
                this.stepCount++
            }
            this.player2IsPass = true
            this.setHistoryOfGame("Игрок 2 пасс")
            if (this.player1IsPass) {
                await this.finishByScore()
            } else {
                this.setWhoseTurn("player1")
                this.send({ whoseTurn: "enemy" }, "player2")
                this.send({ whoseTurn: "user" }, "player1")
            }
        }
    }

}

