extends SceneTree

# Headless smoke check: proves the engine starts and runs a script. Prints one line the wrapper reads.
func _init():
	var total := 0
	for i in range(1, 5):
		total += i * 10
	print("RICK_GODOT_OK engine=", Engine.get_version_info().string, " total=", total)
	quit()
