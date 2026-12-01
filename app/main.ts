import express from 'express'
import "reflect-metadata"
import { authRoute } from './routes/authorization.route.js'
import { enemyRoute } from './routes/enemy.route'
import { startWebSocket } from './routes/webSocket.js'
import { userRoutes } from './routes/user.route'
import { storiesRoute } from './routes/stories.route.js'
import cookieParser from 'cookie-parser'
import http from 'http'
import AppDataSource from './AppDataSource.js'
import { ensureAdminUser, ensureSystemUsers } from './utils/seed.js'
import { adminRoute } from './routes/admin.route.js'
import { reportRoute } from './routes/report.route.js'

try {
    await AppDataSource.initialize()
    await ensureSystemUsers()
    await ensureAdminUser()
    console.log("Data base initialized")
} catch (error) {
    console.log(error)
    process.exit(1)
}

const app = express()
const PORT = Number(process.env.PORT) || 8080

app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
    }
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/stories', storiesRoute)
app.use('/enemy', enemyRoute)
app.use('/auth', authRoute)
app.use('/user', userRoutes)
app.use('/admin', adminRoute)
app.use('/reports', reportRoute)


export const server = http.createServer(app);

server.listen(PORT, () => {
    console.log("Сервер запущен...")
})

startWebSocket();