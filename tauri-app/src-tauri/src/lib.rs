#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use get_if_addrs::get_if_addrs;
use serde::Serialize;
use serde_json::Value;
use std::io::{BufRead, BufReader, Write};
use std::net::{IpAddr, Ipv4Addr, Shutdown, SocketAddr, TcpListener, TcpStream};
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::Emitter;

const ROOM_PORT: u16 = 41_987;
type SharedStream = Arc<Mutex<TcpStream>>;

#[derive(Default)]
struct AppState {
    room: Mutex<Option<RoomRuntime>>,
    participants: Arc<Mutex<Vec<Participant>>>,
    connection: Arc<Mutex<Option<SharedStream>>>,
}

struct RoomRuntime {
    stop: Arc<AtomicBool>,
    room_name: String,
    room_code: String,
}

#[derive(Clone, Serialize)]
struct RadminInfo {
    ip: Option<String>,
    port: u16,
}

#[derive(Clone, Serialize)]
struct RoomInfo {
    name: String,
    code: String,
    ip: String,
    port: u16,
    role: String,
}

#[derive(Clone, Serialize)]
struct RoomEvent {
    kind: String,
    message: String,
    peer: Option<String>,
}

#[derive(Clone, Serialize)]
struct Participant {
    name: String,
    peer: String,
}

fn find_radmin_ip() -> Option<Ipv4Addr> {
    get_if_addrs()
        .ok()?
        .into_iter()
        .find_map(|item| match item.ip() {
            IpAddr::V4(ip) if ip.octets()[0] == 26 => Some(ip),
            _ => None,
        })
}

fn emit_event(
    app: &tauri::AppHandle,
    kind: &str,
    message: impl Into<String>,
    peer: Option<String>,
) {
    let _ = app.emit(
        "room-event",
        RoomEvent {
            kind: kind.to_string(),
            message: message.into(),
            peer,
        },
    );
}

fn send_line(stream: &mut TcpStream, line: &str) {
    let _ = stream.write_all(format!("{}\n", line).as_bytes());
    let _ = stream.flush();
}

fn install_connection(
    app: &tauri::AppHandle,
    stream: TcpStream,
    connection: &Arc<Mutex<Option<SharedStream>>>,
    participants: Option<Arc<Mutex<Vec<Participant>>>>,
    peer_id: Option<String>,
) -> Result<(), String> {
    stream
        .set_nodelay(true)
        .map_err(|error| format!("Не удалось настроить медиаканал: {}", error))?;
    let reader_stream = stream
        .try_clone()
        .map_err(|error| format!("Не удалось открыть канал сигналов: {}", error))?;
    let shared = Arc::new(Mutex::new(stream));
    let shared_for_reader = Arc::clone(&shared);
    *connection
        .lock()
        .map_err(|_| "Не удалось сохранить медиаканал".to_string())? = Some(shared);

    let app_for_reader = app.clone();
    let participants_for_reader = participants;
    let remote_is_host = peer_id.is_none();
    let connection_for_reader = Arc::clone(connection);
    thread::spawn(move || {
        let mut reader = BufReader::new(reader_stream);
        let mut room_closed = false;
        loop {
            let mut line = String::new();
            match reader.read_line(&mut line) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }
            let line = line.trim();
            if let Some(payload) = line.strip_prefix("SIGNAL ") {
                if let Ok(value) = serde_json::from_str::<Value>(payload) {
                    let _ = app_for_reader.emit("room-signal", value);
                }
            } else if let Some(payload) = line.strip_prefix("ROOM_EVENT ") {
                if let Ok(value) = serde_json::from_str::<Value>(payload) {
                    let _ = app_for_reader.emit("room-event", value);
                }
            } else if line == "ROOM_CLOSED" {
                room_closed = true;
                emit_event(
                    &app_for_reader,
                    "room-closed",
                    "Владелец закрыл комнату",
                    None,
                );
                break;
            } else if line == "BYE" {
                break;
            }
        }
        if let (Some(list), Some(peer)) = (participants_for_reader, peer_id) {
            if let Ok(mut list) = list.lock() {
                list.retain(|item| item.peer != peer);
            }
        }
        if let Ok(mut current) = connection_for_reader.lock() {
            if current
                .as_ref()
                .map(|candidate| Arc::ptr_eq(candidate, &shared_for_reader))
                .unwrap_or(false)
            {
                *current = None;
            }
        }
        if !room_closed {
            if remote_is_host {
                emit_event(
                    &app_for_reader,
                    "room-closed",
                    "Владелец вышел, комната закрыта",
                    None,
                );
            } else {
                emit_event(
                    &app_for_reader,
                    "peer-left",
                    "Медиаканал участника закрыт",
                    None,
                );
            }
        }
    });
    Ok(())
}

#[tauri::command]
fn signal_send(message: String, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let connection = state
        .connection
        .lock()
        .map_err(|_| "Не удалось получить медиаканал".to_string())?
        .clone()
        .ok_or_else(|| "Участник ещё не подключён".to_string())?;
    let mut stream = connection
        .lock()
        .map_err(|_| "Не удалось открыть медиаканал".to_string())?;
    stream
        .write_all(format!("SIGNAL {}\n", message.trim()).as_bytes())
        .map_err(|error| format!("Не удалось передать сигнал: {}", error))?;
    stream
        .flush()
        .map_err(|error| format!("Не удалось отправить сигнал: {}", error))?;
    Ok(())
}

#[tauri::command]
fn radmin_info() -> RadminInfo {
    RadminInfo {
        ip: find_radmin_ip().map(|ip| ip.to_string()),
        port: ROOM_PORT,
    }
}

#[tauri::command]
fn create_room(
    name: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<RoomInfo, String> {
    let room_name = name.trim();
    if room_name.is_empty() {
        return Err("Введите название комнаты".to_string());
    }

    let ip = find_radmin_ip().ok_or_else(|| {
        "Radmin VPN не найден. Запустите Radmin VPN и убедитесь, что вы вошли в сеть.".to_string()
    })?;

    let mut room = state
        .room
        .lock()
        .map_err(|_| "Не удалось открыть состояние комнаты")?;
    if room.is_some() {
        return Err("Комната уже создана на этом компьютере".to_string());
    }
    state
        .participants
        .lock()
        .map_err(|_| "Не удалось очистить список участников")?
        .clear();

    let listener = TcpListener::bind(SocketAddr::from((Ipv4Addr::UNSPECIFIED, ROOM_PORT)))
        .map_err(|error| format!("Не удалось открыть порт {}: {}", ROOM_PORT, error))?;
    listener
        .set_nonblocking(true)
        .map_err(|error| format!("Не удалось настроить комнату: {}", error))?;

    let stop = Arc::new(AtomicBool::new(false));
    let stop_for_thread = Arc::clone(&stop);
    let room_name_for_thread = room_name.to_string();
    let room_code = ip.to_string();
    let app_for_thread = app.clone();
    let participants_for_thread = Arc::clone(&state.participants);
    let connection_for_thread = Arc::clone(&state.connection);

    thread::spawn(move || {
        emit_event(
            &app_for_thread,
            "room-ready",
            format!("Комната «{}» готова", room_name_for_thread),
            None,
        );

        while !stop_for_thread.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, peer)) => {
                    let app_for_peer = app_for_thread.clone();
                    let room_name_for_peer = room_name_for_thread.clone();
                    let participants_for_peer = Arc::clone(&participants_for_thread);
                    let connection_for_peer = Arc::clone(&connection_for_thread);
                    thread::spawn(move || {
                        handle_peer(
                            stream,
                            peer.to_string(),
                            &app_for_peer,
                            &room_name_for_peer,
                            &participants_for_peer,
                            &connection_for_peer,
                        )
                    });
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(150));
                }
                Err(error) => {
                    emit_event(
                        &app_for_thread,
                        "error",
                        format!("Ошибка комнаты: {}", error),
                        None,
                    );
                    break;
                }
            }
        }

        emit_event(&app_for_thread, "room-closed", "Комната закрыта", None);
    });

    *room = Some(RoomRuntime {
        stop,
        room_name: room_name.to_string(),
        room_code: room_code.clone(),
    });

    Ok(RoomInfo {
        name: room_name.to_string(),
        code: room_code,
        ip: ip.to_string(),
        port: ROOM_PORT,
        role: "host".to_string(),
    })
}

fn handle_peer(
    mut stream: TcpStream,
    peer: String,
    app: &tauri::AppHandle,
    room_name: &str,
    participants: &Arc<Mutex<Vec<Participant>>>,
    connection: &Arc<Mutex<Option<SharedStream>>>,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(8)));
    let mut line = String::new();
    let accepted = BufReader::new(&mut stream).read_line(&mut line).is_ok();
    if !accepted {
        emit_event(
            app,
            "error",
            "Гость подключился, но не отправил приветствие",
            Some(peer),
        );
        return;
    }

    let safe_room_name = room_name.replace('\r', " ").replace('\n', " ");
    let _ = stream.write_all(format!("TOGETHER/1 OK {}\n", safe_room_name).as_bytes());
    let _ = stream.flush();
    let guest_name = line.trim().strip_prefix("HELLO ").unwrap_or("Гость");
    let guest_name = if guest_name.trim().is_empty() {
        "Гость"
    } else {
        guest_name.trim()
    };
    if let Ok(mut list) = participants.lock() {
        if !list.iter().any(|item| item.peer == peer) {
            list.push(Participant {
                name: guest_name.to_string(),
                peer: peer.clone(),
            });
        }
    }
    let _ = stream.set_read_timeout(None);
    let connection_result = install_connection(
        app,
        stream,
        connection,
        Some(Arc::clone(participants)),
        Some(peer.clone()),
    );
    if connection_result.is_ok() {
        emit_event(
            app,
            "peer-joined",
            format!("{} подключился к комнате", guest_name),
            Some(peer),
        );
    } else {
        emit_event(app, "error", "Не удалось открыть медиаканал гостя", None);
    }
}

#[tauri::command]
fn room_status(state: tauri::State<'_, AppState>) -> Result<Vec<Participant>, String> {
    state
        .participants
        .lock()
        .map(|list| list.clone())
        .map_err(|_| "Не удалось получить список участников".to_string())
}

#[tauri::command]
fn join_room(
    code: String,
    display_name: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<RoomInfo, String> {
    let ip_text = code.trim().trim_start_matches("together://");
    let ip = Ipv4Addr::from_str(ip_text).map_err(|_| {
        "Код комнаты должен содержать Radmin IPv4-адрес, например 26.12.34.56".to_string()
    })?;

    let address = SocketAddr::from((ip, ROOM_PORT));
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_secs(5))
        .map_err(|error| format!("Не удалось подключиться к {}: {}", ip, error))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(5)))
        .map_err(|error| format!("Не удалось настроить подключение: {}", error))?;

    let name = if display_name.trim().is_empty() {
        "Гость"
    } else {
        display_name.trim()
    };
    stream
        .write_all(format!("HELLO {}\n", name).as_bytes())
        .map_err(|error| format!("Не удалось отправить приветствие: {}", error))?;

    let mut response = String::new();
    let mut reader = BufReader::new(
        stream
            .try_clone()
            .map_err(|error| format!("Не удалось открыть ответ комнаты: {}", error))?,
    );
    reader
        .read_line(&mut response)
        .map_err(|error| format!("Хост не ответил: {}", error))?;
    if !response.starts_with("TOGETHER/1 OK") {
        return Err("Хост отклонил подключение".to_string());
    }
    let remote_name = response
        .trim_end()
        .strip_prefix("TOGETHER/1 OK")
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .unwrap_or("Удалённая комната")
        .to_string();

    emit_event(
        &app,
        "connected",
        format!("Подключение к {} установлено", ip),
        Some(ip.to_string()),
    );
    drop(reader);
    let _ = stream.set_read_timeout(None);
    install_connection(&app, stream, &state.connection, None, None)?;
    Ok(RoomInfo {
        name: remote_name,
        code: ip.to_string(),
        ip: ip.to_string(),
        port: ROOM_PORT,
        role: "guest".to_string(),
    })
}

#[tauri::command]
fn leave_room(state: tauri::State<'_, AppState>) -> Result<(), String> {
    let mut room = state
        .room
        .lock()
        .map_err(|_| "Не удалось закрыть комнату")?;
    let closing_host = if let Some(runtime) = room.take() {
        runtime.stop.store(true, Ordering::Relaxed);
        let _ = (&runtime.room_name, &runtime.room_code);
        true
    } else {
        false
    };
    drop(room);
    if let Some(connection) = state
        .connection
        .lock()
        .map_err(|_| "Не удалось закрыть медиаканал")?
        .take()
    {
        if let Ok(mut stream) = connection.lock() {
            send_line(
                &mut stream,
                if closing_host { "ROOM_CLOSED" } else { "BYE" },
            );
            let _ = stream.shutdown(Shutdown::Both);
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            radmin_info,
            create_room,
            join_room,
            leave_room,
            room_status,
            signal_send
        ])
        .run(tauri::generate_context!())
        .expect("error while running Together");
}
