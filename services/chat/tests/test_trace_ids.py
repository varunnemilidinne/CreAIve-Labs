from creaive_chat.store import uuid_ids


def test_trace_source_ids_are_uuids_only():
    ids = ["fact:trades_generated", "doc:f7eeb780-641a-480e-851a-13cd06530963", "playbook:plumbing"]
    assert uuid_ids(ids) == ["f7eeb780-641a-480e-851a-13cd06530963"]
