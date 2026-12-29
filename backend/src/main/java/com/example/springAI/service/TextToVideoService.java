package com.example.springAI.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

@Service
public class TextToVideoService {

    // Hugging Face Inference Router endpoint (replaces deprecated api-inference.huggingface.co)
    private static final String DEFAULT_API_URL =
            "https://router.huggingface.co/hf-inference/models/TencentARC/AnimeGamer";

    @Value("${hf.api.key:}")
    private String configuredApiKey;

    @Value("${hf.video.api.url:" + DEFAULT_API_URL + "}")
    private String apiUrl;

    private List<String> resolveApiKeys() {
        String envKey = System.getenv("HF_API_KEY");
        String rawKeys = (envKey != null && !envKey.isBlank()) ? envKey : configuredApiKey;
        if (rawKeys == null || rawKeys.isBlank()) {
            throw new IllegalStateException(
                    "Hugging Face API key is not configured. Set the HF_API_KEY environment variable "
                            + "(comma-separated fallback keys supported) or configure hf.api.key.");
        }
        List<String> keys = Arrays.stream(rawKeys.split(","))
                .map(String::trim)
                .filter(k -> !k.isEmpty())
                .collect(Collectors.toList());
        if (keys.isEmpty()) {
            throw new IllegalStateException(
                    "Hugging Face API key is not configured. Set the HF_API_KEY environment variable.");
        }
        return keys;
    }

    private static String escapeJson(String value) {
        if (value == null) return "";
        return value
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t");
    }

    public byte[] generateVideo(String prompt) {
        List<String> apiKeys = resolveApiKeys();
        String targetUrl = (apiUrl != null && !apiUrl.isBlank()) ? apiUrl : DEFAULT_API_URL;
        RestTemplate restTemplate = new RestTemplate();

        String requestBody = String.format("{\"inputs\": \"%s\"}", escapeJson(prompt));

        Exception lastError = null;
        for (int i = 0; i < apiKeys.size(); i++) {
            String apiKey = apiKeys.get(i);
            try {
                HttpHeaders headers = new HttpHeaders();
                headers.set("Authorization", "Bearer " + apiKey);
                headers.setContentType(MediaType.APPLICATION_JSON);

                HttpEntity<String> entity = new HttpEntity<>(requestBody, headers);
                ResponseEntity<byte[]> response =
                        restTemplate.exchange(targetUrl, HttpMethod.POST, entity, byte[].class);

                if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                    return response.getBody(); // video bytes (.mp4 or .webm)
                }
            } catch (Exception ex) {
                lastError = ex;
                System.err.println("Hugging Face video key #" + (i + 1) + " failed: " + ex.getMessage());
            }
        }

        throw new RuntimeException(
                "All configured Hugging Face API keys failed or were exhausted."
                        + (lastError != null ? " Last error: " + lastError.getMessage() : ""));
    }
}
