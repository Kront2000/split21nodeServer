import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Relation, Unique } from "typeorm"
import { Games } from "./Games"
import { Users } from "./Users"

export enum ReportStatus {
    PENDING = "pending",
    DISMISSED = "dismissed",
    BANNED = "banned",
}

@Entity()
@Unique(["reporter", "game"])
export class Reports {
    @PrimaryGeneratedColumn()
    id!: number

    @ManyToOne(() => Users, { nullable: false })
    @JoinColumn({ name: "reporter_id" })
    reporter!: Relation<Users>

    @ManyToOne(() => Users, { nullable: false })
    @JoinColumn({ name: "reported_user_id" })
    reported!: Relation<Users>

    @ManyToOne(() => Games, { nullable: false })
    @JoinColumn({ name: "game_id" })
    game!: Relation<Games>

    @Column({ type: "varchar", length: 1000 })
    reason!: string

    @Column({ type: "varchar", length: 16, default: ReportStatus.PENDING })
    status!: ReportStatus

    @Column({ type: "timestamptz", default: () => "CURRENT_TIMESTAMP" })
    created_at!: Date
}
