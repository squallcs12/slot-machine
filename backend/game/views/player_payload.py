def player_payload(user) -> dict:
    return {"username": user.username, "balance": user.wallet.balance}
