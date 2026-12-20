from itertools import count

from app.main import create_app as build

numbers = count(13900000000)


def create_app(*args, **kwargs):
    return build(*args, mock_sms=True, **kwargs)


def signup(client, seed=True):
    phone = str(next(numbers))
    data = {"phone": phone, "purpose": "login"}
    code = client.post("/v1/auth/code", json=data).json()["mockCode"]
    ticket = client.post("/v1/auth/verify", json={**data, "code": code}).json()["ticket"]
    response = client.post(
        "/v1/auth/complete",
        json={
            "phone": phone,
            "ticket": ticket,
            "action": "register",
            "password": "Test12345",
            "includeSamples": seed,
        },
    )
    response.raise_for_status()
    return response.json()["access"]
