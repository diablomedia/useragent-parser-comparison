package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/ua-parser/uap-go/uaparser"
	"go.yaml.in/yaml/v3"
)

const version = "0.0.0+eb720b3"

type namedVersion struct {
	Name    *string `json:"name"`
	Version *string `json:"version"`
}

type parsedDevice struct {
	Name     *string `json:"name"`
	Brand    *string `json:"brand"`
	Type     *string `json:"type"`
	IsMobile *bool   `json:"ismobile"`
}

func value(text string) *string {
	if text == "" {
		return nil
	}
	return &text
}

func versionParts(parts ...string) *string {
	populated := make([]string, 0, len(parts))
	for _, part := range parts {
		if part != "" {
			populated = append(populated, part)
		}
	}
	if len(populated) == 0 {
		return nil
	}
	return value(strings.Join(populated, "."))
}

func run() error {
	started := time.Now()
	if len(os.Args) < 2 {
		return fmt.Errorf("pass a user-agent file")
	}
	benchmark := len(os.Args) > 2 && os.Args[2] == "--benchmark"
	adapterDir, err := filepath.Abs(filepath.Join(filepath.Dir(os.Args[0]), ".."))
	if err != nil {
		return err
	}
	regexes, err := os.ReadFile(filepath.Join(adapterDir, "data", "uap-core", "regexes.yaml"))
	if err != nil {
		return err
	}
	var definitions uaparser.RegexDefinitions
	if err := yaml.Unmarshal(regexes, &definitions); err != nil {
		return err
	}
	parser, err := uaparser.New(uaparser.WithRegexDefinitions(definitions))
	if err != nil {
		return err
	}
	initTime := time.Since(started).Seconds()

	file, err := os.Open(os.Args[1])
	if err != nil {
		return err
	}
	defer file.Close()
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 4096), 1024*1024)
	results := make([]any, 0)
	parseTime := 0.0
	for scanner.Scan() {
		agent := strings.TrimSuffix(scanner.Text(), "\r")
		if agent == "" {
			continue
		}
		before := time.Now()
		client := parser.Parse(agent)
		elapsed := time.Since(before).Seconds()
		parseTime += elapsed
		if benchmark {
			continue
		}
		browser := namedVersion{}
		platform := namedVersion{}
		device := parsedDevice{}
		if client.UserAgent != nil {
			browser.Name = value(client.UserAgent.Family)
			browser.Version = versionParts(client.UserAgent.Major, client.UserAgent.Minor, client.UserAgent.Patch)
		}
		if client.Os != nil {
			platform.Name = value(client.Os.Family)
			platform.Version = versionParts(client.Os.Major, client.Os.Minor, client.Os.Patch, client.Os.PatchMinor)
		}
		if client.Device != nil {
			device.Name = value(client.Device.Model)
			device.Brand = value(client.Device.Brand)
		}
		results = append(results, map[string]any{
			"useragent": agent,
			"parsed":    map[string]any{"browser": browser, "platform": platform, "device": device},
			"time":      elapsed,
		})
	}
	if err := scanner.Err(); err != nil {
		return err
	}
	var memory runtime.MemStats
	runtime.ReadMemStats(&memory)
	return json.NewEncoder(os.Stdout).Encode(map[string]any{
		"results":     results,
		"parse_time":  parseTime,
		"init_time":   initTime,
		"memory_used": memory.Sys,
		"version":     version,
	})
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
